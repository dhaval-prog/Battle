// Dessert, Phase 5: where the landscape goes (built by landscape.js). Trees, poles and the masterplan's own
// objects (W01, W02, C01, C02) are in masterplan.js (TREES, POLES, WIRES, OBJECTS; their corrections in
// PLACEMENT_FIXES). Here: the desert plants, the small things by the doors and the details along the edge.
//
// Every place below was read off the reference plan (sheet 08: `px`, its pixel) and turned to metres the same
// way as everything else (masterplan.js toWorld); where that point fell on a building, a lane, a doorway, the
// edge or another object it was moved to the nearest clear place (`moved`, metres). Sizes are estimated (the
// plan gives none for plants or furniture). `at` is plan metres (x east, y north); `rot` degrees anticlockwise.

// Trees: how each is grown (sizes estimated from the sheets: palms 10.5-12 m on sheets 06-07, the broad
// leafy trees 6-6.5 m with a canopy about as wide as they are tall, as drawn on sheet 08).
export const TREE_DESIGN = {
  palm: { trunkR: [0.24, 0.16], crown: 1.9, lean: [3, 9], fronds: 18, frondLen: [2.6, 3.4], dead: 5, dates: 3 },
  leafy: { trunkR: 0.24, fork: [1.7, 2.3], limbs: [4, 5], crown: 0.95, clusters: 34 },
};
// Electricity poles (sheet 08 draws them as tall wooden poles with one cross-arm and the wires running off
// it): 10.5 m (masterplan), the cross-arm 1.8 m wide 0.4 m below the top, three insulators on it, three wires
// to the next pole sagging about 2% of the span.
export const POLE_DESIGN = { r: [0.14, 0.11], arm: 1.8, armDrop: 0.4, insulators: [-0.75, 0, 0.75], sag: 0.02, sunk: 0.3 };

// 5.2 Desert vegetation: sparse, where the plan draws a plant (agaves, dry shrubs, rounded bushes, tufts of
// dry grass). Nothing else is planted: the village stays a desert.
export const VEGETATION = [
  { id: 'V01', kind: 'agave', px: [935, 255], at: [-17.11, 22.37], moved: 1.2 },
  { id: 'V02', kind: 'agave', px: [925, 345], at: [-15.33, 16.71], moved: 1.8 },
  { id: 'V03', kind: 'shrub', px: [920, 380], at: [-16.39, 15.13], moved: 1.55 },
  { id: 'V04', kind: 'agave', px: [685, 402], at: [-26.12, 14.51], moved: 1.25 },
  { id: 'V05', kind: 'tufts', px: [900, 455], at: [-17.26, 13.38] },
  { id: 'V06', kind: 'agave', px: [1117, 605], at: [-10.35, 6.69], moved: 1.6 },
  { id: 'V07', kind: 'shrub', px: [1165, 715], at: [-5.13, 0.96], moved: 2 },
  { id: 'V08', kind: 'tufts', px: [1410, 185], at: [2, 25.24], moved: 0.8 },
  { id: 'V09', kind: 'bush', px: [1860, 255], at: [20.57, 22.31], moved: 0.15 },
  { id: 'V10', kind: 'agave', px: [1623, 515], at: [11.77, 12.97], moved: 2.3 },
  { id: 'V11', kind: 'agave', px: [1945, 625], at: [20.05, 4.62], moved: 4.05 },
  { id: 'V12', kind: 'shrub', px: [1990, 700], at: [22.27, -0.57], moved: 4.65 },
  { id: 'V13', kind: 'tufts', px: [1980, 555], at: [25.82, 6.08], moved: 2.95 },
  { id: 'V14', kind: 'agave', px: [2000, 740], at: [26.06, -2.54], moved: 3.4 },
  { id: 'V15', kind: 'agave', px: [855, 855], at: [-21.25, -2.68], moved: 2.65 },
  { id: 'V16', kind: 'shrub', px: [790, 1190], at: [-21.54, -18.52], moved: 0.4 },
  { id: 'V17', kind: 'agave', px: [1275, 1300], at: [-7.35, -21.96], moved: 5.15 },
  { id: 'V18', kind: 'agave', px: [1990, 770], at: [25.35, -3.64], moved: 3.2 },
  { id: 'V19', kind: 'bush', px: [1960, 820], at: [22.51, -2.09], moved: 2.05 },
  { id: 'V20', kind: 'agave', px: [2030, 1020], at: [26.39, -11.39], moved: 0.85 },
  { id: 'V21', kind: 'shrub', px: [1930, 1060], at: [23.72, -15.36], moved: 2.2 },
  { id: 'V22', kind: 'bush', px: [1640, 1280], at: [15.55, -25.1], moved: 4.3 }, // (0.7 m south: BLDG 16B moved for an alley)
  { id: 'V23', kind: 'tufts', px: [1720, 1275], at: [16.57, -24.77], moved: 2.63 }, // (0.8 m south: BLDG 16B moved for an alley)
];

// 5.4 Small things by the doors and in the open (benches, jars, crates, barrels, a bucket, a scatter of stones),
// each set against the wall it is drawn by (`rot`: square to that wall), never in front of a door. C01 and C02
// are the masterplan's OBJECTS (crates by BLDG 11, a barrel by the market). The plan's two circular stone
// arrangements are the wells' paving rings (R01, R02: built in phase 4 with the wells).
// (C01 and C02 are built from masterplan.js OBJECTS at their placed() spots, turned square to the wall each
// stands by.)
export const OBJECT_TURN = { C01: 6, C02: 10 };
export const DECOR = [
  { id: 'E01', kind: 'bench', px: [1220, 365], at: [-8.01, 17.8], rot: 95, moved: 3.35 },
  { id: 'E02', kind: 'jars', px: [1185, 375], at: [-8.96, 17.1], rot: 5, moved: 2.9 },
  { id: 'E03', kind: 'crates', px: [1760, 430], at: [17.09, 12.49], rot: 16, moved: 2.05 },
  { id: 'E04', kind: 'jars', px: [1640, 485], at: [11.4, 13.9], rot: 105, moved: 1.9 },
  { id: 'E05', kind: 'barrels', px: [1175, 575], at: [-4.69, 5.76], rot: 105, moved: 2.95 },
  { id: 'E07', kind: 'bucket', px: [1755, 1035], at: [14.85, -12.66], rot: 12, moved: 1.65 },
  { id: 'E08', kind: 'jars', px: [1720, 1100], at: [14.35, -14.75], rot: 102, moved: 0.7 },
  { id: 'E09', kind: 'barrels', px: [1240, 1170], at: [-2.48, -18.34], rot: 12, moved: 1.45 },
  { id: 'S01', kind: 'stones', px: [900, 450], at: [-18.54, 13.19], moved: 1.3 },
];

// 5.5 Along the edge: clusters of rocks on the berm, dry plants, and eroded runnels where sand washes over the
// edge (`rot` points out over the edge). Spaced 2-3 m apart round the whole edge, kept off buildings, lanes,
// doorways and the things above.
export const PERIMETER = [
  { id: 'PE01', kind: 'rocks', at: [28.57, 0.07], rot: -4 },
  { id: 'PE02', kind: 'edgeplants', at: [28.36, 4.91], rot: 7 },
  { id: 'PE03', kind: 'rocks', at: [28.30, 7.47], rot: 14 },
  { id: 'PE04', kind: 'rocks', at: [27.49, 10.52], rot: 1 },
  { id: 'PE05', kind: 'erosion', at: [27.86, 13.22], rot: 10 },
  { id: 'PE06', kind: 'rocks', at: [22.10, 23.20], rot: 63 },
  { id: 'PE07', kind: 'edgeplants', at: [19.34, 24.02], rot: 79 },
  { id: 'PE08', kind: 'erosion', at: [16.70, 24.97], rot: 83 },
  { id: 'PE09', kind: 'erosion', at: [10.47, 25.52], rot: 80 },
  { id: 'PE10', kind: 'erosion', at: [5.54, 25.98], rot: 109 },
  { id: 'PE11', kind: 'erosion', at: [0.78, 25.89], rot: 102 },
  { id: 'PE12', kind: 'erosion', at: [-4.67, 26.04], rot: 95 },
  { id: 'PE13', kind: 'erosion', at: [-12.81, 25.02], rot: 81 },
  { id: 'PE14', kind: 'rocks', at: [-17.80, 23.57], rot: 104 },
  { id: 'PE15', kind: 'rocks', at: [-19.83, 22.44], rot: 128 },
  { id: 'PE16', kind: 'edgeplants', at: [-27.61, 12.48], rot: 156 },
  { id: 'PE17', kind: 'edgeplants', at: [-28.30, 10.25], rot: 162 },
  { id: 'PE18', kind: 'edgeplants', at: [-28.56, 7.22], rot: 172 },
  { id: 'PE19', kind: 'rocks', at: [-28.59, 2.04], rot: 173 },
  { id: 'PE20', kind: 'erosion', at: [-29.30, -0.24], rot: -172 },
  { id: 'PE21', kind: 'rocks', at: [-28.57, -8.88], rot: -178 },
  { id: 'PE22', kind: 'edgeplants', at: [-29.05, -13.60], rot: -176 },
  { id: 'PE23', kind: 'rocks', at: [-28.47, -16.10], rot: -152 },
  { id: 'PE24', kind: 'edgeplants', at: [-26.54, -17.37], rot: -110 },
  { id: 'PE25', kind: 'edgeplants', at: [-20.08, -21.66], rot: -131 },
  { id: 'PE26', kind: 'erosion', at: [-15.78, -24.67], rot: -112 },
  { id: 'PE27', kind: 'rocks', at: [-13.20, -24.44], rot: -94 },
  { id: 'PE28', kind: 'erosion', at: [2.68, -25.80], rot: -77 },
  { id: 'PE29', kind: 'erosion', at: [11.10, -25.91], rot: -87 },
  { id: 'PE30', kind: 'erosion', at: [16.22, -25.22], rot: -88 },
  { id: 'PE31', kind: 'rocks', at: [19.23, -24.67], rot: -78 },
  { id: 'PE32', kind: 'edgeplants', at: [21.59, -23.55], rot: -78 },
  { id: 'PE33', kind: 'edgeplants', at: [24.37, -23.25], rot: -66 },
  { id: 'PE34', kind: 'erosion', at: [29.37, -17.83], rot: -7 },
  { id: 'PE35', kind: 'erosion', at: [29.39, -15.12], rot: 2 },
  { id: 'PE36', kind: 'rocks', at: [29.06, -12.39], rot: 0 },
  { id: 'PE37', kind: 'rocks', at: [28.78, -6.44], rot: -1 },
  { id: 'PE38', kind: 'rocks', at: [28.71, -3.29], rot: -4 },
];
