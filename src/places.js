// 以 -Z 為北，+Z 為通海的主航道。視點與注視位置均用世界座標。
export const places = [
  { name: 'Βασίλειαι πύλαι', english: 'Royal Gate', eye: [-2.75, 13.75, 255.6], aim: [-2.36, 16.4, 220], fov: 58, walk: true },
  { name: 'Δίδυμοι πύργοι', english: 'Twin Towers', eye: [0, 13.75, 297], aim: [0, 24, 218], fov: 58, walk: true },
  { name: 'Στοὰ Ποσειδῶνος', english: 'Portico of Poseidon', eye: [7.4, 52.75, 29], aim: [0, 57, 15], fov: 60, walk: true },
  { name: 'Βασίλειος κρήνη', english: 'Royal Fountain', eye: [130, 24.2, 121], aim: [137, 23, 70], fov: 56 },
  { name: 'Κεραμεικός', english: 'Potters’ Quarter', eye: [85.3, 13.75, 442], aim: [85.3, 14.65, 427], fov: 59, walk: true },
  { name: 'Ἱππόδρομος', english: 'Hippodrome', eye: [4, 21, 873], aim: [104, 16, 845], fov: 51 },
  { name: 'Νεώσοικοι', english: 'Ship Sheds', eye: [95, 3.6, 1105], aim: [106, 4.8, 1050], fov: 55 },
  { name: 'Βασίλειος νῆσος', english: 'Royal Island', eye: [147, 128, 309], aim: [0, 42, 0], fov: 49 },
  { name: 'Τρεῖς κύκλοι', english: 'Three Rings', eye: [0, 1660, 1910], aim: [0, 0, 365], fov: 57, survey: true },
  { name: 'Σηκός', english: 'Inner Sanctuary', eye: [1.4, 52.75, 19], aim: [0, 55, 1], fov: 64, walk: true },
  { name: 'Γέφυρα τῆς νήσου', english: 'Island Bridge', eye: [39, 16, 314], aim: [0, 19, 230], fov: 56 },
  { name: 'Νεὼς Ποσειδῶνος', english: 'Temple of Poseidon', eye: [33, 56, 62], aim: [0, 65, 6], fov: 61 },
  { name: 'Λουτρά', english: 'Baths', eye: [2, 16, 407], aim: [-35, 17, 444], fov: 55 },
  { name: 'Διῶρυξ', english: 'Sea Canal', eye: [35, 1460, -1200], aim: [0, 0, 154], fov: 55 },
  { name: 'Βασίλειοι κῆποι', english: 'Royal Gardens', eye: [-195, 310, 655], aim: [0, 23, 0], fov: 34 },
  { name: 'Ἑσπέριος πύργος', english: 'Western Tower', eye: [-5.8, 13.75, 243.1], aim: [-7.15, 13.84, 242.3], fov: 51, walk: true },
  { name: 'Ἱερὰ κλῖμαξ', english: 'Sacred Steps', eye: [1.5, 13.75, 189.35], aim: [1, 12.57, 187.58], fov: 44, walk: true },
  { name: 'Κεραμεῖον', english: 'Pottery Workshop', eye: [84.6, 13.75, 409], aim: [82.8, 13.16, 409.94], fov: 56, walk: true },
  { name: 'Ὑφαντεῖον', english: 'Weaving House', eye: [84.9, 13.75, 442.2], aim: [82.8, 13.27, 441.14], fov: 54, walk: true },
  { name: 'Θύραι τοῦ νεώ', english: 'Temple Doors', eye: [1.98, 52.75, 12.66], aim: [4.1, 53.04, 11], fov: 48, walk: true },
  { name: 'Οἰκίαι', english: 'Inner District', eye: [200, 80, 554], aim: [234, 15, 307], fov: 42 },
  { name: 'Ἑσπερία ἀγορά', english: 'Western Market', eye: [-104, 13.75, 427], aim: [-109, 13.7, 421], fov: 55, walk: true },
  { name: 'Πόλις καὶ προάστειον', english: 'City and Outskirts', eye: [0, 905, 2165], aim: [0, 0, 60], fov: 50 },
  {
    name: 'Ἄγαλμα Ποσειδῶνος', english: 'Statue of Poseidon', eye: [0, 52.75, -13], aim: [0, 59.45, -32], fov: 47, walk: true,
    portrait: { span: .438 },
  },
  { name: 'Ἵπποι πτερωτοί', english: 'Winged Horses', eye: [5.64, 56.12, -23.8], aim: [.35, 56.6, -31], fov: 45 },
  { name: 'Πρόσωπον Ποσειδῶνος', english: 'Face of Poseidon', eye: [-3, 63, -27], aim: [0, 66, -37], fov: 38 },
  {
    name: 'Ὑπὸ τὴν γέφυραν', english: 'Beneath the Bridge', eye: [-74, 1.35, 667], aim: [109, 0, 752], fov: 61,
    portrait: { aim: [55, 6, 773] },
  },
  { name: 'Ἀποβάθρα', english: 'Landing Stage', eye: [115, 1.31, 1083], aim: [107, 0.7, 1081], fov: 56 },
  { name: 'Χαλκοῦν τεῖχος', english: 'Bronze Seawall', eye: [38, 2.15, 289], aim: [125, 6, 255], fov: 54 },
  {
    name: 'Στοὰ τῶν πηγῶν', english: 'Portico of the Springs', eye: [126.4, 22.75, 103], aim: [131, 22, 90], fov: 55, walk: true,
    portrait: { aim: [133, 22.3, 90] },
  },
  { name: 'Χρυσῆ κρήνη', english: 'Golden Fountain', eye: [127, 22.75, 95], aim: [135.5, 22.25, 88], fov: 44, walk: true },
  { name: 'Φοίνικες', english: 'Date Palms', eye: [-2.2, 13.75, 231], aim: [-11.8, 18.6, 214], fov: 49, walk: true },
  { name: 'Τρίβος τοῦ κήπου', english: 'Garden Path', eye: [42, 13.75, 221.4], aim: [48, 14.2, 218], fov: 61, walk: true },
  { name: 'Ἔξω λιμήν', english: 'Outer Harbor', eye: [110, 285, 2117], aim: [20, 35, 80], fov: 43 },
  {
    name: 'Κύκλοι καὶ ὄρη', english: 'Rings and Mountains', eye: [0, 795, 2250], aim: [0, 70, 76], fov: 52,
    portrait: { eye: [0, 1105, 3130], aim: [0, 74, 145], span: .487 },
  },
  { name: 'Χρυσοῦν ἅρμα', english: 'Golden Chariot', eye: [6.48, 57.52, -39], aim: [0, 56, -35], fov: 44 },
  {
    name: 'Στοὰ Νηρῄδων', english: 'Gallery of the Nereids', eye: [0, 52.75, -2], aim: [0, 56.7, -29], fov: 57, walk: true,
    portrait: { span: 0.65 },
  },
  {
    name: 'Νηρῂς ἐπὶ δελφῖνος', english: 'Nereid on a Dolphin', eye: [4.7, 52.75, -17.63], aim: [7.59, 52.8, -17.63], fov: 44, walk: true,
    portrait: { span: 0.49 },
  },
  {
    name: 'Πτυχαὶ τοῦ πέπλου', english: 'Folds of the Robe', eye: [4.9, 52.75, -8.47], aim: [7.59, 52.81, -8.47], fov: 45, walk: true,
    portrait: { span: 0.49 },
  },
  {
    name: 'Ἑκατὸν Νηρῇδες', english: 'One Hundred Nereids', eye: [1, 60, 7.1], aim: [0, 52, -23], fov: 55,
    portrait: { span: 0.64 },
  },
  { name: 'Ἄλσος παρὰ τὴν διώρυχα', english: 'Canal Grove', eye: [0, 135, 1685], aim: [87, 32, 1965], fov: 49 },
  { name: 'Παραποταμία ὁδός', english: 'Riverside Walk', eye: [28.8, 13.75, 1707], aim: [46, 23, 1850], fov: 53, walk: true },
  { name: 'Ἀντιπέρας ὄχθη', english: 'Far Shore', eye: [74, 18, 663], aim: [122, 18, 499], fov: 47 },
  { name: 'Ἀγέλη ἰχθύων', english: 'School of Fish', eye: [54.47, -4.41, 294.55], aim: [59.4, -4.34, 289.71], fov: 50, dive: true },
  { name: 'Βάθρα τῆς γεφύρας', english: 'Bridge Piers', eye: [19, -5.67, 290], aim: [7, 5, 291], fov: 75 },
  { name: 'Βυθός', english: 'Seabed', eye: [69, -9.14, 303], aim: [62, -9.6, 291], fov: 64 },
  { name: 'Ναῦς ἐμπορική', english: 'Merchant Ship', eye: [71, 1.75, 311], aim: [60, 3.35, 294], fov: 42, vessel: 0, followSeconds: 24,
    berth: { eye: [-100, 4.8, 1086], aim: [-92, 2.82, 1061] },
    portrait: { eye: [57, 1.43, 315], aim: [58, 3.52, 294], span: .4 } },
  { name: 'Ἅμαξα', english: 'Horse Cart', eye: [-4.25, 14.58, 249.6], aim: [-1.55, 12.94, 245.53], fov: 42, speed: 1.49,
    featured: { freight: 0 },
    portrait: { aim: [-1.36, 12.94, 245.53], span: .405 } },
  { name: 'Ἁρματοδρομία', english: 'Chariot Race', eye: [26, 13.6, 863], aim: [22.1, 13.18, 857.8], fov: 39, orbit: 3.49 / 858,
    featured: { racing: 51 },
    portrait: { span: .46 } },
  { name: 'Ἐλαιὼν καὶ ὄρη', english: 'Olive Grove and Mountains', eye: [0, 1345, -2750], aim: [0, 405, -7830], fov: 32 },
  { name: 'Κεραμέων ἀγορά', english: 'Potters’ Market', eye: [85.63, 13.53, 440.38], aim: [84.68, 13.28, 437.5], fov: 39, restart: true },
  { name: 'Τρόπις', english: 'Keel', eye: [58, -3.74, 298.5], aim: [58, .4, 294], fov: 82, vessel: 0, followSeconds: 24 },
  { name: 'Νηρῄς', english: 'Nereid', eye: [-6.13, 53.17, -3.89], aim: [-7.59, 53.17, -3.89], fov: 55, statue: true },
  { name: 'Πρόθυρον', english: 'Temple Entrance', eye: [2.28, 52.75, 14.96], aim: [4.14, 52.72, 13.13], fov: 47, walk: true },
  { name: 'Ψηφίδες', english: 'Floor Mosaic', eye: [-.5, 58.2, -9.7], aim: [0, 51, -12.55], fov: 48 },
  { name: 'Λύχνοι χαλκοῖ', english: 'Bronze Lamps', eye: [-3.97, 53.11, -10.56], aim: [-5.49, 52.98, -12], fov: 46 },
  { name: 'Φατνώματα', english: 'Coffered Ceiling', eye: [-3, 53.2, -17.6], aim: [-4.3, 66, -24], fov: 68 },
  { name: 'Ποσειδῶν Ἵππιος', english: 'Poseidon and the Horses', eye: [0, 52.75, -7.73], aim: [0, 61.15, -28.1], fov: 57, walk: true },
  { name: 'Ἀγὼν ἱππικός', english: 'The Games', eye: [0, 581, 1156], aim: [0, 11, 777], fov: 34, restart: true },
  { name: 'Καμπὴ ἱπποδρόμου', english: 'The Bend', eye: [-32, 78, 936], aim: [70, 14, 856], fov: 55, restart: true },
  { name: 'Θεαταί', english: 'The Spectators', eye: [55, 13.75, 856.27], aim: [61, 14, 850.67], fov: 49, walk: true, restart: true },
  { name: 'Ἱπποστάσιον', english: 'Stables', eye: [725, 13.75, 592], aim: [725, 13.96, 602], fov: 55, walk: true, restart: true },
  { name: 'Ἐμπόριον', english: 'Trading Port', eye: [-27, 61, 765], aim: [22, 1, 642], fov: 53, restart: true },
  { name: 'Ἀετός', english: 'Temple Pediment', eye: [-22.8, 73.5, 54], aim: [0, 69, 23], fov: 55 },
  { name: 'Ἡνίοχος', english: 'The Charioteer', eye: [7.2, 74.9, 40], aim: [7, 74.8, 29], fov: 33 },
  { name: 'Φατνώματα', english: 'Starred Coffers', eye: [2, 53, 5], aim: [0, 71, -7], fov: 72 },
  { name: 'Πρόναος', english: 'Temple Forecourt', eye: [6, 56, 98], aim: [0, 63, -1], fov: 49 },
  { name: 'Ἀναθήματα', english: 'Votive Offerings', eye: [9.54, 52.75, 17.56], aim: [9.79, 52.57, 16.28], fov: 46, walk: true },
  { name: 'Ναὸς Ποσειδῶνος', english: 'Hall of Poseidon', eye: [0, 52.75, 3], aim: [0, 57.2, -26], fov: 57, walk: true },
  { name: 'Ἱστουργός', english: 'Weaver', eye: [86.277, 13.541, 432.943], aim: [86.447, 13.506, 433.712], fov: 30, restart: true, featured: { market: 'textiles' } },
  { name: 'Ἔμπορος', english: 'Merchant', eye: [86.32, 13.653, 433.185], aim: [86.698, 13.614, 432.389], fov: 30, restart: true, featured: { market: 'textiles' } },
  { name: 'Κανηφόρος', english: 'Basket Bearer', eye: [83.78, 13.456, 397.51], aim: [83.589, 13.435, 396.81], fov: 31, restart: true, featured: { market: 'baskets' } },
  { name: 'Ὁδοιπόρος', english: 'Traveller', eye: [83.79, 13.543, 397.41], aim: [83.62, 13.558, 398.207], fov: 33, restart: true, featured: { market: 'baskets' } },
  { name: 'Συνωρίδες', english: 'Chariot Teams', eye: [22, 230, 1093], aim: [22, 13.4, 857.7], fov: 10, orbit: 3.49 / 858 },
  { name: 'Θεμέλια', english: 'Quay Foundations', eye: [-186.16, -6.29, 190.23], aim: [-185.15, -4.66, 182.41], fov: 73, restart: true },
  { name: 'Ἰχθύες', english: 'Fish at the Pier', eye: [205.42, -6.91, 175.08], aim: [196.87, -5.42, 176.62], fov: 73, restart: true },
  { name: 'Λιθοδομία', english: 'Stonework', eye: [197.68, -6.89, 170.34], aim: [194.09, -7.21, 172.61], fov: 72, restart: true },
  { name: 'Μήκων', english: 'Poppy', eye: [13.79, 13.707, 202.34], aim: [12.24, 13.5, 201.72], fov: 31, restart: true },
  { name: 'Περίπατος', english: 'Garden Walk', eye: [41.33, 13.75, 221.62], aim: [44.16, 13.24, 223.06], fov: 49, walk: true, restart: true },
  { name: 'Ἄλσος', english: 'Sacred Grove', eye: [46.15, 13.75, 197.7], aim: [50.2, 15.61, 192.3], fov: 56, restart: true },
  { name: 'Ἐλαία', english: 'Olive Tree', eye: [48.4, 13.75, 188], aim: [51, 17.4, 193], fov: 56, restart: true },
  { name: 'Κυπάρισσοι', english: 'Cypresses', eye: [52, 25, 248], aim: [28, 23, 186], fov: 52, restart: true },
  { name: 'Ἄνθη', english: 'Flowers', eye: [12.2, 40.7, 78.96], aim: [14.2, 40.62, 76.76], fov: 45, restart: true },
  { name: 'Ἁμάξιτος ὁδός', english: 'Cart Road', eye: [.4, 29.4, 130], aim: [0, 12.2, 269], fov: 11.8, restart: true },
  { name: 'Πῦρ', english: 'Gate Brazier', eye: [-2.6, 13.75, 253.45], aim: [-6, 15.1, 246.9], fov: 39, walk: true },
  { name: 'Φοίνικες', english: 'Palms at the Gate', eye: [0, 20, 215], aim: [76, 51, 255], fov: 58 },
  { name: 'Ἑσπέρα', english: 'Western Sky', eye: [0, 55, 215], aim: [-118, 75, 219], fov: 35 },
  { name: 'Ἱερὰ ὁδός', english: 'Processional Way', eye: [0, 38, 312], aim: [0, 65, 0], fov: 39 },
  { name: 'Ἡ ἀνατολή', english: 'Eastern Sky', eye: [0, 34, 288], aim: [130, 41, 312], fov: 57 },
  { name: 'Λαμπάδες', english: 'Bridge Lights', eye: [-1.16, 13.75, 305], aim: [0, 17, 244], fov: 48, walk: true },
  { name: 'Αὐλὴ τῶν λουτρῶν', english: 'Bath Court', eye: [-17.4, 13.75, 440], aim: [-66, 17, 453], fov: 62, walk: true, restart: true },
  { name: 'Βόρειος αὐλή', english: 'North Court', eye: [-66.4, 13.75, -174.4], aim: [-68, 13.1, -205], fov: 58, walk: true, restart: true },
  { name: 'Δυτικὴ κλῖμαξ', english: 'West Stair', eye: [-51, 49.75, -.4], aim: [-175, 18, 1], fov: 53, walk: true, restart: true },
  { name: 'Παρὰ τὸ τεῖχος', english: 'Along the Seawall', eye: [-28, 13.75, -545.3], aim: [0, 14, -546], fov: 61, walk: true, restart: true },
  { name: 'Γειτονία', english: 'Residential Quarter', eye: [128, 13.75, -1464], aim: [62, 14, -1470], fov: 56, walk: true, restart: true },
  { name: 'Στενωπός', english: 'Side Street', eye: [46, 13.75, -1662], aim: [6, 14, -1663], fov: 55, walk: true, restart: true },
  { name: 'Πλωτὴ ἀποβάθρα', english: 'Pontoon', eye: [107.428, 2.4, 1086.212], aim: [101.887, 2, 1080.708], fov: 50, restart: true },
  { name: 'Ναυστάθμου στέγη', english: 'Above the Ship Sheds', eye: [111.267, 13.72, 1067.268], aim: [103.184, 13.4, 1062.506], fov: 54, restart: true },
  { name: 'Ἄνθρακες', english: 'Glowing Coals', eye: [-4.32, 16.7, 250], aim: [-6.39, 15.43, 247.57], fov: 44 },
  { name: 'Περίστασις', english: 'Temple Colonnade', eye: [-20, 52.75, 19], aim: [-19, 56, -9], fov: 58, walk: true },
  { name: 'Σκιαὶ πυρός', english: 'Fire Shadows', eye: [-.4, 13.75, 251], aim: [-3, 12.7, 244.5], fov: 58, walk: true, restart: true },
  { name: 'Παρὰ τὸν τρίποδα', english: 'Beside the Tripod', eye: [-3.2, 13.75, 243.6], aim: [-4.2, 13.1, 248.2], fov: 55, walk: true, restart: true },
  { name: 'Ἱστία', english: 'Sails', eye: [80, 40, 320], aim: [58, 0, 294], fov: 45, restart: true },
  {
    name: 'Πόλις καὶ θάλαττα', english: 'City and Sea',
    eye: [2330, 3950, 1540], aim: [0, 0, 2290], fov: 81,
    portrait: { eye: [0, 4150, 3020], aim: [0, 0, 2960], fov: 110, below: 1.32 },
  },
  {
    name: 'Στόμα τῆς διώρυγος', english: 'Canal Mouth',
    eye: [1350, 2630, 7560], aim: [0, 0, 5370], fov: 65,
    portrait: { eye: [275, 2630, 7560], aim: [0, 0, 5160] },
  },
  {
    name: 'Φῶτα ἐν τῷ κήπῳ', english: 'Garden Lights',
    eye: [-55, 102, 222], aim: [-55.0866, 12, 221.95], fov: 35,
  },
  { name: 'Κρόκος', english: 'Crocus', eye: [11.9, 13.87, 217.46], aim: [11.799, 13.644, 216.997], fov: 38 },
  { name: 'Ἄνθη', english: 'Wildflowers', eye: [42.8, 13.89, 220.25], aim: [42.534, 13.68, 219.653], fov: 41 },
  { name: 'Κεράμια', english: 'Painted Vessels', eye: [84.1, 13.46, 409.86], aim: [82.9, 13.2, 409.87], fov: 39 },
  { name: 'Ὑφάσματα', english: 'Woven Cloth', eye: [84.22, 13.45, 442.52], aim: [82.8, 13.26, 441.48], fov: 41 },
  { name: 'Πείσματα', english: 'Mooring Lines', eye: [105.6, 1.52, 1086.2], aim: [104.04, 1.39, 1085.45], fov: 44 },
  { name: 'Πίθοι', english: 'Storage Jars', eye: [101.4, 2.18, 1091.1], aim: [101.8, 1.29, 1084.35], fov: 36 },
  { name: 'Πρῷρα', english: 'Ship’s Bow', eye: [107, 1.23, 1071.65], aim: [108.6, 1.58, 1066.45], fov: 47 },
  { name: 'Νεώριον', english: 'Boathouse', eye: [107.64, 1.55, 1075.72], aim: [108.88, 2.4, 1064.6], fov: 43 },
  { name: 'Ἰχθύες', english: 'Fish beneath the Waves', eye: [65.85, 3.4, 289.25], aim: [64, -3, 286], fov: 44, restart: true },
  { name: 'Πάσσαλοι', english: 'Wharf Piles', eye: [107.2, 2.6, 1084.8], aim: [103.5, -1.68, 1084], fov: 48 },
  { name: 'Χρύσοφρυς', english: 'Gilt-head Bream', eye: [54.47, -4.41, 294.55], aim: [57.4, -4.07, 287.8], fov: 19, restart: true, portrait: { fov: 44 } },
  { name: 'Πυρσός', english: 'Harbor Torch', eye: [104.6, 1.9, 1070.4], aim: [108.98, 1.61, 1068.9], fov: 50 },
  { name: 'Φόρτος', english: 'Ship’s Cargo', eye: [107.73, 1.74, 1059.06], aim: [107.02, 1.2, 1057.8], fov: 51,
    restart: true, portrait: { aim: [106.9, 1.23, 1057.93], fov: 62 } },
  { name: 'Ἱστίον συνεσταλμένον', english: 'Furled Sail', eye: [109.23, 7.18, 1061.22], aim: [109.19, 7.23, 1059.8], fov: 40,
    restart: true, portrait: { aim: [109.2, 7.15, 1059.75], fov: 54 } },
  { name: 'Κρηπίς', english: 'Temple Steps', eye: [3.6, 49, 37.72], aim: [3.72, 48.67, 35.43], fov: 55 },
  { name: 'Λυχνοῦχος', english: 'Bronze Lamp Stand', eye: [2.7, 52.41, 28.2], aim: [3.25, 53.55, 27.54], fov: 60 },
  { name: 'Κρήνη', english: 'Fountain Basin', eye: [130.12, 22.09, 91.05], aim: [134.62, 22.85, 88.41], fov: 53 },
  { name: 'Κρουνός', english: 'Bronze Spout', eye: [132.48, 23.64, 89.65], aim: [134.06, 24.16, 89], fov: 35 },
  { name: 'Ῥανίδες', english: 'Water Drops', eye: [132.75, 22.43, 89.82], aim: [133.12, 21.61, 89], fov: 51 },
  { name: 'Πηδάλιον', english: 'Steering Oar', eye: [54.65, 2.52, 297.63], aim: [53.45, 1, 296.61], fov: 48, vessel: 0 },
  { name: 'Στάμνοι', english: 'Storage Vessels', eye: [-112.569, 13.75, 420.734], aim: [-113.805, 12.872, 419.946], fov: 46 },
  { name: 'Ὀπώρα', english: 'Summer Fruit', eye: [212.18374273, 13.584, 827.16845627], aim: [212.05115602, 13.179, 826.36100672], fov: 42 },
  { name: 'Ἀκρωτήριον', english: 'Headland', eye: [280, 99, 6317], aim: [-5500, 290, 6157], fov: 31 },
  { name: 'Ἀρτέμων', english: 'Foresail', eye: [119.0513, 6.15, 269.7123], aim: [115.1035, 2.1, 277.7729], fov: 57, vessel: 1 },
  { name: 'Σκηνὴ νεώς', english: 'Ship’s Awning', eye: [153.1849, 3.84, 266.3227], aim: [153.6214, 1.91, 260.3307], fov: 52, vessel: 2 },
  { name: 'Στόμα διώρυχος', english: 'Sea Gate', eye: [7, 3.3, 6399], aim: [38.8, 18, 6354], fov: 56 },
  { name: 'Φρυκτωρία', english: 'Coastal Watchtower', eye: [135, 35, 6382], aim: [134, 35, 6357], fov: 42 },
  { name: 'Ἁλιευτικὰ ὄργανα', english: 'Fishing Tackle', eye: [299.64507, 2.06099, -33.22326], aim: [299.28375, 1.09271, -35.36867], fov: 59, vessel: 6 },
  { name: 'Κύρτος', english: 'Fish Trap', eye: [299.44607, 1.62652, -34.06375], aim: [300.1032, 1.0992, -35.33333], fov: 41, vessel: 6 },
  { name: 'Δίκτυον', english: 'Fishing Net', eye: [299.43449, 1.51528, -33.55425], aim: [298.59753, .93209, -34.70745], fov: 44, vessel: 6 },
  { name: 'Σάκκος', english: 'Linen Sack', eye: [101.1017, 1.71, 1078.7729], aim: [100.4943, 1.38, 1078.5088], fov: 40 },
  { name: 'Κιβώτιον', english: 'Wooden Chest', eye: [101.7673, 1.31, 1075.8174], aim: [102.4334, 1.021, 1074.6799], fov: 40 },
  { name: 'Σχοινίον', english: 'Coiled Rope', eye: [103.2585, 1.58, 1083.4311], aim: [103.443, .81, 1082.8311], fov: 40 },
  { name: 'Βάθρον γεφύρας', english: 'Bridge Pier', eye: [14, 1.2, 289.7], aim: [7, 3.68, 290], fov: 56 },
  { name: 'Ὑπὸ τὴν γέφυραν', english: 'Beneath the Bridge', eye: [0, 1.28, 298], aim: [0, 4.6, 320], fov: 64 },
  { name: 'Προάστειον', english: 'Outskirts', eye: [-863, 123, 1747], aim: [-581, 12, 2067], fov: 49 },
  { name: 'Παραλία', english: 'Shoreline', eye: [341, 97, 6398], aim: [0, 4, 6370], fov: 44 },
  { name: 'Χρυσοῦν ποτήριον', english: 'Golden Cup', eye: [9.86, 52.944, 17.32], aim: [9.51, 52.598, 16.553], fov: 35 },
  { name: 'Χάλκεος ἀμφορεύς', english: 'Bronze Amphora', eye: [9.72, 52.85, 16.997], aim: [9.806, 52.743, 16.16], fov: 34 },
  { name: 'Πήλινος πίθος', english: 'Clay Pithos', eye: [102.0382, 1.67, 1084.5505], aim: [101.3866, 1.35, 1083.2861], fov: 54 },
  { name: 'Πέλαγος', english: 'Open Sea', eye: [0, -4.27, 6399], aim: [6.14, -4.8, 6398.5], fov: 57, restart: true },
  { name: 'Τροχιλία', english: 'Hoist', eye: [112.65372, 1.75, 1068.3426], aim: [113.38887, 3.31, 1066.44522], fov: 44 },
  { name: 'Κλεῖθρον', english: 'Door Bolt', eye: [91.9728, 1.91, 1051.61992], aim: [90.80876, 2.42, 1047.90277], fov: 43 },
  { name: 'Κῶπαι', english: 'Spare Oars', eye: [94.1797, 1.61, 1062.35015], aim: [98.18021, 2.22, 1062.80667], fov: 53 },
  { name: 'Προλιμήν', english: 'Outer Harbor', eye: [676, 75, 1395], aim: [491, 6, 1219], fov: 50 },
  { name: 'Κρόσσοι', english: 'Fringe', eye: [83.92, 13.37, 442.08], aim: [82.89, 13.26, 441.32], fov: 33 },
  { name: 'Δῶμα', english: 'Roof Terrace', eye: [1564.147, 33.823, 230.744], aim: [1578.479, 25.409, 220.875], fov: 52 },
  { name: 'Στενωπός', english: 'Coastal Lane', eye: [249, 26, 6308], aim: [229, 22, 6277], fov: 50 },
  { name: 'Ἐξώστης', english: 'Balcony', eye: [207, 22, 6316], aim: [215, 17, 6302], fov: 55 },
  { name: 'Χρυσοῦς δελφίς', english: 'Golden Dolphin', eye: [6.81, 52.75, -16.94], aim: [7.56, 52.704, -16.93], fov: 43 },
  { name: 'Ὀφθαλμός', english: 'Inlaid Eye', eye: [7.213, 52.714, -17.044], aim: [7.38, 52.683, -17.014], fov: 39 },
  { name: 'Θυρίς', english: 'Window', eye: [211, 19.8, 6310], aim: [214.25, 18.2, 6302], fov: 41 },
  { name: 'Διάπλους', english: 'Canal Voyage', eye: [14.93, 2.38, 1338.69], aim: [15.4, 2.16, 1355.4], fov: 62, vessel: 872, voyage: true },
  { name: 'Ἔκπλους', english: 'Out to Sea', eye: [2.2, 6, 6290], aim: [10, 2.65, 6311], fov: 43,
    vessel: 873, followSeconds: 39, berth: { eye: [1.6, 6, 6290], aim: [10, 3, 6327] } },
  { name: 'Ναύσταθμος', english: 'Canal Harbor', eye: [163, 119, 6563], aim: [0, 0, 6350], fov: 53, restart: true },
  { name: 'Ἀποβάθρα', english: 'Cargo Landing', eye: [13.2, 3.35, 1441], aim: [22, 3.6, 1447], fov: 55, restart: true },
  { name: 'Κυβερνήτης', english: 'Helmsman', eye: [16.6, 2.34, 1333], aim: [15.4, 1.89, 1331.04], fov: 46, vessel: 872, followSeconds: 1950 },
  { name: 'Φάρος', english: 'Harbor Beacon', eye: [203, 15, 6510], aim: [148, 6.46, 6449], fov: 42, restart: true },
  { name: 'Εἴσπλους', english: 'Inbound Ships', eye: [-2, 3.2, 6360], aim: [-10, 3.9, 6329], fov: 39, restart: true },
  { name: 'Ἐπίνειον', english: 'Sea Passage', eye: [-3, 3060, 756], aim: [0, 0, 3240], fov: 63, restart: true },
  { name: 'Παροδία', english: 'Canal Towpath', eye: [26.54, 13.75, 3087], aim: [24, 11.4, 3102], fov: 55, walk: true },
  { name: 'Ὑπὸ τὰς καμάρας', english: 'Harbor Crossing', eye: [34, 3.4, 1313], aim: [0, 8.42, 1330], fov: 48, restart: true },
  { name: 'Ὑπὸ τὴν πύλην', english: 'Under the Gate', eye: [10.8, -4.1, 1348], aim: [15.4, -4, 1357], fov: 64, restart: true },
  { name: 'Παράπλους', english: 'Passing Sails', eye: [17, 4, 6280], aim: [1, 4.5, 6339], fov: 48, restart: true },
  { name: 'Πέλαγος', english: 'Open Sea', eye: [117, 178, 6210], aim: [0, 4, 6588], fov: 49, restart: true },
  { name: 'Ὄχθαι', english: 'Canal Banks', eye: [0, 25, 2093], aim: [0, 7.3, 2151], fov: 36, restart: true },
  { name: 'Φρέαρ', english: 'Street Well', eye: [25.9, 13.75, -1680.78], aim: [20.6, 13.27, -1677.65], fov: 45, walk: true, restart: true },
  { name: 'Παραλία ἀγορά', english: 'Coastal Market', eye: [241, 13.66, 6286.55], aim: [235.6, 13.58, 6277.91], fov: 53, walk: true },
  { name: 'Κλύδων', english: 'Breaking Waves', eye: [169, 4.2, 6474], aim: [154, .5, 6458], fov: 54, restart: true },
  { name: 'Κέραμοι', english: 'Roof Tiles', eye: [214, 30, 463], aim: [201, 26, 462], fov: 64 },
  {
    name: 'Ἄστυ καὶ πεδίον', english: 'City and Plain', eye: [0, 936, 2560], aim: [0, 201, 101], fov: 45,
    portrait: { eye: [0, 1650, 3250], aim: [0, 120, 127], span: .5 },
  },
  { name: 'Αὐλαί', english: 'Courtyards', eye: [180, 43, 1839], aim: [132, 16, 1812], fov: 45 },
  { name: 'Ἄνθος', english: 'Blossom', eye: [42.685, 13.81, 219.99], aim: [42.565, 13.618, 219.661], fov: 27, restart: true },
  {
    name: 'Ἀφρός', english: 'Sea Spray', eye: [155.77, 1.04, 6386.6], aim: [153.82, .67, 6390.72], fov: 51,
    portrait: { aim: [153.61, .62, 6389.43] }, restart: true,
  },
  { name: 'Κλάδοι ἐλαίας', english: 'Olive Branches', eye: [46.6, 17.54, 189.3], aim: [46.85, 18.03, 190.3], fov: 42 },
  {
    name: 'Φύλλα ἐλαίας', english: 'Olive Leaves', eye: [48.41, 18.37, 191.14],
    aim: [48.9142, 19.1101, 191.9503], fov: 32,
  },
  {
    name: 'Προσβολὴ τῶν κυμάτων', english: 'Wave Impact', eye: [154.97, .79, 6386.76],
    aim: [153.71, .47, 6389.04], fov: 49, restart: true,
  },
  {
    name: 'Ἐν τοῖς φύλλοις', english: 'Inside the Canopy', eye: [42.4, 15.6, 223.24],
    aim: [43, 15.9, 224.5], fov: 44,
  },
  {
    name: 'Ῥανίδες τῆς θαλάττης', english: 'Sea Droplets', eye: [154.62, 1.39, 6387.6],
    aim: [154.25, .12, 6388.37], fov: 44, restart: true,
  },
  {
    name: 'Διάλογος', english: 'Conversation', eye: [86.277, 13.541, 432.943],
    aim: [86.475, 13.54, 433.715], fov: 21, restart: true, startTime: 4.93,
    featured: { market: 'textiles' },
    portrait: { aim: [86.433, 13.528, 433.715], fov: 38 },
  },
  {
    name: 'Καμπὴ τῆς ἁμάξης', english: 'Cart at the Turn', eye: [0, 12.91, 828.45],
    aim: [0, 13.11, 821.4], fov: 43, restart: true, startTime: 386.82,
    featured: { freight: 0 },
    portrait: { eye: [0, 13.26, 833.9], aim: [0, 13.14, 821.4], span: .49 },
  },
  {
    name: 'Στενωποὶ τοῦ λιμένος', english: 'Harbor Lanes', eye: [871, 134, 1614],
    aim: [522, 64, 1430], fov: 44,
    portrait: { aim: [504, 53, 1451], fov: 61 },
  },
];

// The two paved towpaths connect to the inner city. The coastal square
// has its own walk grid beyond the intervening residential blocks.
function towpath(x, z) {
  return z > 1710 && z < 6329 && Math.abs(x) > 25.4 && Math.abs(x) < 28.05;
}

export function landing(position, walk) {
  const { x, z } = position;
  if (z >= 1710 && z < 6465 && Math.abs(x) < 65) {
    const bank = x < 0 ? -1 : 1;
    const pz = Math.min(z, 6328);
    for (const u of [x, 26.54 * bank, 27.51 * bank, 25.69 * bank]) {
      const h = walk.floor(u, pz);
      if (towpath(u, pz) && !walk.blocked(u, h, pz)) return [u, h, pz];
    }
  }
  // 近岸優先就近落地，水面和遠郊則尋找鄰近可站立處。
  const market = walk.atMarket?.(x, z);
  if (market || Math.hypot(x, z) < 1830) {
    for (let d = 0; d < 171; d += d < 10 ? 1 : 4) {
      const n = d === 0 ? 1 : 48;
      for (let i = 0; i < n; i += 1) {
        const angle = 2 * Math.PI * i / n;
        const px = x + d * Math.sin(angle);
        const pz = z - d * Math.cos(angle);
        const y = walk.floor(px, pz);
        const open = market ? walk.atMarket(px, pz) : Math.hypot(px, pz) < 1715;
        if (open && !walk.blocked(px, y, pz)) return [px, y, pz];
      }
    }
  }
  return places[1].eye;
}

export function walkStep(position, dx, dz, walk) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .28));
  const allowed = (x, z) => (Math.hypot(x, z) < 1724 || towpath(x, z) || walk.atMarket?.(x, z))
    && !walk.blocked(x, walk.floor(position.x, position.z), z);
  for (let i = 0; i < n; i += 1) {
    const x = position.x + dx / n;
    const z = position.z + dz / n;
    if (allowed(x, position.z)) position.x = x;
    if (allowed(position.x, z)) position.z = z;
  }
}
