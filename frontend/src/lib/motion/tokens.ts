export const motionTokens = {
  micro: 0.12,
  standard: 0.2,
  panel: 0.32,
  navigation: 0.4,
  cinematic: 0.7,
  matchReveal: 1.2,
} as const;

export const spatialSpring = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 28,
  mass: 0.9,
};

export const snappySpring = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 32,
  mass: 0.8,
};

export const easeSpatial = [0.16, 1, 0.3, 1] as const;
