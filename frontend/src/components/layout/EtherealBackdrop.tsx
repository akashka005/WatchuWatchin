import React from 'react';

/**
 * Static, zero-animation architectural dark backdrop.
 * Avoids animating large blur/backdrop-filter layers (baseline-ui performance rule)
 * and avoids multicolor/purple gradients.
 */
export const EtherealBackdrop: React.FC = () => (
  <div
    className="fixed inset-0 -z-10 bg-[#09090B] pointer-events-none select-none"
    aria-hidden="true"
  />
);
