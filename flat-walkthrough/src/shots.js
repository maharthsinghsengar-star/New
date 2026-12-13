// Camera choreography. Coordinates in metres; sets are offset in x (bed1 +20, bed2 +40, bath +60, balcony +80).
export const FPS = 30;
export const XFADE = 1.0; // seconds of dissolve between consecutive shots

export const SHOTS = [
  { name: '01_entrance', dur: 9, sets: ['lobby', 'living'], title: true, fadeIn: 1.5, doorOpen: [3.6, 7.6], env: .25, exposure: 1.0,
    keys: [{ p: [-3.05, 1.62, 2.35], t: [-0.1, 1.55, 2.75], fov: 46 }, { p: [-2.1, 1.58, 2.85], t: [0.2, 1.4, 3.05] }, { p: [-1.05, 1.52, 3.1], t: [1.5, 1.3, 3.0], fov: 50 }] },
  { name: '02_living_reveal', dur: 10, sets: ['living', 'lobby'], doorsOpen: true, label: 'Living Room',
    keys: [{ p: [0.35, 1.55, 3.15], t: [2.2, 1.25, 1.6], fov: 52 }, { p: [1.15, 1.52, 2.95], t: [2.9, 1.05, 0.9] }, { p: [1.75, 1.48, 2.85], t: [3.9, 0.95, 1.1], fov: 54 }] },
  { name: '03_reading_shelf', dur: 7, sets: ['living'], label: 'Reading Nook', kicker: 'LIVING ROOM', dof: { aperture: .0035, maxblur: .007 },
    keys: [{ p: [1.3, 1.6, 0.95], t: [0.12, 1.5, 0.75], fov: 38 }, { p: [1.3, 1.58, 1.5], t: [0.12, 1.5, 1.45], fov: 36 }] },
  { name: '04_living_wide', dur: 9, sets: ['living'],
    keys: [{ p: [3.85, 1.7, 3.55], t: [1.4, 1.15, 0.5], fov: 56 }, { p: [3.35, 1.6, 3.3], t: [1.0, 1.2, 0.6] }, { p: [2.9, 1.55, 3.15], t: [0.5, 1.2, 0.9], fov: 56 }] },
  { name: '05_mural', dur: 8, sets: ['living', 'lobby'], label: 'The Mural Wall', kicker: 'LIVING ROOM',
    keys: [{ p: [2.05, 1.25, 1.35], t: [1.15, 1.45, 3.9], fov: 48 }, { p: [1.45, 1.35, 2.15], t: [1.2, 1.45, 3.9] }, { p: [1.2, 1.42, 2.55], t: [1.2, 1.5, 3.9], fov: 46 }] },
  { name: '06_beads_to_dining', dur: 9, sets: ['living'], label: 'Dining', easeK: .5,
    keys: [{ p: [3.3, 1.5, 2.7], t: [3.1, 1.3, 5.5], fov: 52 }, { p: [3.3, 1.5, 3.9], t: [2.95, 1.15, 6.0] }, { p: [3.2, 1.55, 4.55], t: [2.75, 0.85, 6.0], fov: 54 }] },
  { name: '07_kitchen', dur: 8, sets: ['living'], label: 'Kitchen',
    keys: [{ p: [3.55, 1.62, 6.25], t: [6.8, 1.2, 5.6], fov: 52 }, { p: [4.2, 1.6, 6.15], t: [6.9, 1.15, 6.0] }, { p: [4.7, 1.58, 6.05], t: [6.7, 1.1, 6.6], fov: 56 }] },
  { name: '08_bedroom', dur: 10, sets: ['bed1'], label: 'Bedroom', env: .3,
    keys: [{ p: [22.35, 1.55, 0.45], t: [21.0, 0.85, 3.4], fov: 56 }, { p: [22.4, 1.5, 1.1], t: [21.8, 1.0, 4.4] }, { p: [22.45, 1.48, 1.7], t: [22.7, 1.2, 6.0], fov: 54 }] },
  { name: '09_arched_mirror', dur: 7, sets: ['bed1'], env: .3,
    keys: [{ p: [22.8, 1.48, 3.3], t: [22.85, 1.35, 6.2], fov: 44 }, { p: [22.85, 1.46, 4.45], t: [22.85, 1.35, 6.2], fov: 44 }] },
  { name: '10_bedroom_two', dur: 10, sets: ['bed2'], label: 'Second Bedroom', easeK: .55,
    keys: [{ p: [45.75, 1.56, 0.62], t: [42.2, 1.3, 1.8], fov: 54 }, { p: [44.8, 1.57, 0.64], t: [41.4, 1.25, 3.6] },
           { p: [43.5, 1.6, 1.2], t: [41.5, 1.3, 4.9], fov: 58 }, { p: [43.2, 1.62, 1.5], t: [41.2, 1.35, 5.0], fov: 58 }] },
  { name: '10b_bedroom_two_tv', dur: 8, sets: ['bed2'],
    keys: [{ p: [42.05, 1.3, 5.15], t: [41.95, 1.2, 0], fov: 58 }, { p: [42.05, 1.48, 4.6], t: [41.95, 1.38, 0] }, { p: [42.05, 1.58, 4.05], t: [41.9, 1.45, 0], fov: 56 }] },
  { name: '11_bathroom', dur: 7, sets: ['bath'], label: 'Bathroom',
    keys: [{ p: [61.15, 1.62, 2.45], t: [60.95, 0.75, 0.3], fov: 58 }, { p: [61.1, 1.6, 2.2], t: [61.0, 1.25, 0], fov: 56 }, { p: [61.05, 1.58, 2.0], t: [61.1, 1.6, 0], fov: 56 }] },
  { name: '12_balcony', dur: 9, sets: ['balcony'], label: 'Balcony', env: .12, exposure: 1.0, warmth: .6, fadeOut: 1.0,
    keys: [{ p: [80.7, 1.6, 5.0], t: [80.8, 1.0, 0], fov: 56 }, { p: [80.7, 1.58, 4.0], t: [81.2, 1.1, 0.6] }, { p: [80.75, 1.55, 3.2], t: [82.5, 1.25, 1.6], fov: 54 }] },
  { name: '13_end', dur: 6, sets: [], endCard: true, keys: [{ p: [0, 0, 0], t: [0, 0, 1] }] },
];
