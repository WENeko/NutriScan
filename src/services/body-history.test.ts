import { beforeEach, describe, expect, it, vi } from "vitest";
import { cloudRepository } from "@/services/local-db/cloud-repository";
import { readSessionsInRange } from "@/services/training-days";
import {
  deleteBodyMeasurement,
  listBodyMeasurements,
  listExerciseSessions,
  parseBodyMeasurementDraft,
  sessionDurationMinutes,
  updateBodyMeasurement,
} from "./body-history";

vi.mock("@/services/local-db/cloud-repository", () => ({ cloudRepository: { from: vi.fn() } }));
vi.mock("@/services/training-days", () => ({ readSessionsInRange: vi.fn() }));

function query(result: { data?: any; error?: any } = { data: null, error: null }) {
  const q: any = {};
  for (const method of ["select", "eq", "order", "update", "delete"]) q[method] = vi.fn(() => q);
  q.range = vi.fn(() => q);
  q.then = (resolve: (value: any) => unknown) => resolve(result);
  return q;
}

beforeEach(() => vi.clearAllMocks());

describe("journal des pesées", () => {
  it("accepte les virgules et conserve les mesures absentes", () => {
    expect(parseBodyMeasurementDraft({ weight: "82,4", bodyFat: "", muscleMass: "41.2" })).toEqual({
      weight_kg: 82.4, body_fat_percent: null, muscle_mass_kg: 41.2,
    });
    expect(() => parseBodyMeasurementDraft({ weight: "", bodyFat: "", muscleMass: "" })).toThrow("au moins une");
    expect(() => parseBodyMeasurementDraft({ weight: "0", bodyFat: "", muscleMass: "" })).toThrow("poids");
  });

  it("met à jour uniquement la date et le compte de la pesée", async () => {
    const q = query();
    vi.mocked(cloudRepository.from).mockReturnValue(q);
    const values = { weight_kg: 83.1, body_fat_percent: null, muscle_mass_kg: 42 };
    await updateBodyMeasurement("user-1", "2027-01-01", values);
    expect(q.update).toHaveBeenCalledWith(values);
    expect(q.eq).toHaveBeenNthCalledWith(1, "user_id", "user-1");
    expect(q.eq).toHaveBeenNthCalledWith(2, "recorded_at", "2027-01-01");
  });

  it("supprime uniquement la pesée du compte et du jour choisis", async () => {
    const q = query();
    vi.mocked(cloudRepository.from).mockReturnValue(q);
    await deleteBodyMeasurement("user-1", "2027-01-01");
    expect(q.delete).toHaveBeenCalled();
    expect(q.eq).toHaveBeenNthCalledWith(1, "user_id", "user-1");
    expect(q.eq).toHaveBeenNthCalledWith(2, "recorded_at", "2027-01-01");
  });

  it("lit toutes les pages du journal", async () => {
    const first = query({ data: Array.from({ length: 500 }, (_, i) => ({ recorded_at: `2027-01-${String(i + 1).padStart(2, "0")}`, weight_kg: 80 })), error: null });
    const second = query({ data: [], error: null });
    vi.mocked(cloudRepository.from).mockReturnValueOnce(first).mockReturnValueOnce(second);
    const rows = await listBodyMeasurements("user-1");
    expect(rows).toHaveLength(500);
    expect(first.range).toHaveBeenCalledWith(0, 499);
    expect(second.range).toHaveBeenCalledWith(500, 999);
  });
});

  it("ignore les entrées sans aucune mesure corporelle", async () => {
    const q = query({
      data: [
        { recorded_at: "2027-01-01", weight_kg: null, body_fat_percent: null, muscle_mass_kg: null, active_calories_kcal: 250 },
        { recorded_at: "2027-01-02", weight_kg: 82.5, body_fat_percent: null, muscle_mass_kg: null },
      ],
      error: null,
    });
    vi.mocked(cloudRepository.from).mockReturnValue(q);
    const rows = await listBodyMeasurements("user-1");
    expect(rows).toHaveLength(1);
    expect(rows[0].recorded_at).toBe("2027-01-02");
  });

describe("journal des séances", () => {
  it("filtre les sources, dédoublonne et trie les séances", async () => {
    vi.mocked(readSessionsInRange).mockResolvedValue([
      { source_package: "other", start_time: "2027-01-01T08:00:00Z", end_time: "2027-01-01T09:00:00Z" },
      { source_package: "approved", start_time: "2027-01-01T08:00:00Z", end_time: "2027-01-01T09:00:00Z" },
      { source_package: "approved", start_time: "2027-01-01T08:00:00Z", end_time: "2027-01-01T09:00:00Z" },
      { source_package: "approved", start_time: "2027-01-02T08:00:00Z", end_time: "2027-01-02T08:30:00Z" },
    ]);
    const rows = await listExerciseSessions(["approved"], new Date("2027-01-03T12:00:00Z"));
    expect(rows).toHaveLength(2);
    expect(rows[0].start_time).toBe("2027-01-02T08:00:00Z");
    expect(sessionDurationMinutes(rows[0])).toBe(30);
  });
});
