# Component rules
- Keep Health Connect read controls in DataSourcesSettings and write controls in HealthNutritionSettings; AppPermissionsSettings handles device permissions only, avoiding duplicate health controls.
- Use IntakeRemindersSettings for profile and library entry points, saving reminders independently of profile goals to avoid stale profile writes.
