import React from "react";

interface HybridScanIconProps {
  className?: string;
}

/** Icône hybride mi-code-barres (haut-gauche) / mi-QR (bas-droite) séparée en diagonale. */
const HybridScanIcon: React.FC<HybridScanIconProps> = ({ className = "w-4 h-4" }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    {/* Barres EAN en haut à gauche */}
    <path d="M4 5v8" />
    <path d="M7 5v6" />
    <path d="M10 5v4" />
    <path d="M13 5v2" />
    {/* Séparation diagonale */}
    <path d="M4 20L20 4" strokeWidth="1.6" />
    {/* Motifs QR en bas à droite */}
    <rect x="14.5" y="14.5" width="5.5" height="5.5" rx="1" />
    <path d="M17.2 17.2h.1" strokeWidth="2.4" />
    <path d="M18 10h2v2" />
    <path d="M10 18h2v2" />
  </svg>
);

export default HybridScanIcon;