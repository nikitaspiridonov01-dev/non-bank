import Foundation

/// A real 35-line dm receipt, 10 071.00 RSD: the same 22.50 paper bag on
/// lines 1 and 8, two adjacent identical pairs (lines 19–20 and 27–28)
/// and two different products at the same price next to each other
/// (lines 10–11). The items as the live backend's first model returned
/// them for a photo of it (one product renamed): names without the "(Б)"
/// tax mark, only the line total.
enum DmReceipt {
    static let lines: [(String, Double)] = [
        ("dm pap. kesa recik.1kom/KOM", 22.5),
        ("dmBio nap./soje Natur 1l/KOM", 134.1),
        ("NIVEA GEL/BRIJ 200ML/KOM", 535.5),
        ("DROZLI KOMBUHA KLASIK 330ml/KOM", 242.1),
        ("Clin Peony sred.za staklo 500m/KOM", 202.5),
        ("ARIEL MOUNTAIN SPRING kap.70/1/KOM", 1844.1),
        ("LISTERINE C.S.G.tec.za.u.500ml/KOM", 760.5),
        ("dm pap. kesa recik.1kom/KOM", 22.5),
        ("TDO IKIGAI omek. za ves 760ml/KOM", 265.5),
        ("UNTOUCHED 0.min.v.sa a.l/dJ500ml/KOM", 166.5),
        ("UNTOUCHED 0.m.v.sa a.l/dJ500ml/KOM", 166.5),
        ("Rosa prir.miner.voda gaz.500ml/KOM", 54),
        ("L'OREAL MEN EXP.tg HydraH300ml/KOM", 391.5),
        ("Johnson's bedtime ulje 300ml/KOM", 566.1),
        ("ost.SHOT MANGO,?Ili i kur.60ml/KOM", 242.1),
        ("Dove refresh.care t sapun500ml/KOM", 332.1),
        ("dmBio leblebija 350g/KOM", 134.1),
        ("Sredstvo za negu 100ml/KOM", 1259.1),
        ("dmBio ratatuja 380g/KOM", 269.1),
        ("dmBio ratatuja 380g/KOM", 269.1),
        ("FINO green life sundjer 2kom/KOM", 76.5),
        ("Balea higl.gel/ruke 50ml/KOM", 89.1),
        ("Balea deo kris. ant. 100g/KOM", 251.1),
        ("DEZINFEK dez.povrsina/koze 50/KOM", 170.1),
        ("Profissimo kese za sme?e 75kom/KOM", 121.5),
        ("Sportness en.?tangl. 45g/KOM", 143.1),
        ("Orbit WHITE SPEARMINT 14g/KOM", 80.1),
        ("Orbit WHITE SPEARMINT 14g/KOM", 80.1),
        ("Cotonove stapici 200 kom/KOM", 157.5),
        ("Barebells protein 55g/KOM", 314.1),
        ("AREON JELKICA VANILLA/KOM", 125.1),
        ("FINO KESE ZA PEC.5KO/KOM", 89.1),
        ("ORBIT BUBBLE 14G/KOM", 67.5),
        ("dmBio bela ?ok./b. 100g/KOM", 341.1),
        ("Ukrana kesa velika Prazni.1/1/KOM", 85.5),
    ]

    static let printedTotal = 10071.0
}
