// Περιεχόμενο της ιστοσελίδας (αρχική). Αποθηκεύεται στη βάση (πίνακας menu, γραμμή "site")
// και αλλάζει από το διαχειριστικό → καρτέλα «Ιστοσελίδα». Αυτές είναι οι αρχικές τιμές.

// Τα στρογγυλά εικονίδια (ίδια με το παλιό site). kind = ποιο σχέδιο εικονιδίου.
export const SOCIAL_KINDS = {
  facebook: { label: "Facebook", color: "#9CCBC5" },
  google: { label: "Google", color: "#CF8478" },
  tripadvisor: { label: "Tripadvisor", color: "#34D39A" },
  instagram: { label: "Instagram", color: "#E4007C" },
  box: { label: "BOX", color: "#FF8A00" },
  wolt: { label: "Wolt", color: "#00C2E8" },
  efood: { label: "e-food", color: "#E5312B" },
  tiktok: { label: "TikTok", color: "#111111" },
  other: { label: "Άλλο", color: "#777777" },
};

export const DEFAULT_LINKS = [
  { kind: "facebook", label: "Facebook", url: "https://www.facebook.com/grillpapachristouchatzipetrou/", on: true },
  { kind: "google", label: "Google", url: "https://g.page/r/CUyI_OaAgECZEB0/review", on: true },
  { kind: "tripadvisor", label: "Tripadvisor", url: "https://www.tripadvisor.com.gr/Restaurant_Review-g189506-d19268365-Reviews-Psitopoleio_Papachristou-Trikala_Trikala_Region_Thessaly.html", on: true },
  { kind: "instagram", label: "Instagram", url: "https://www.instagram.com/psitopoleiopapachristou_/", on: true },
  { kind: "box", label: "BOX", url: "https://box.gr/delivery/trikala/pshtopwleio-papaxrhstou-trikala", on: true },
  { kind: "wolt", label: "Wolt", url: "https://wolt.com/el/grc/trikala/restaurant/psistaria-papachristou", on: true },
  { kind: "efood", label: "e-food", url: "https://www.e-food.gr/delivery/trikala/psitopoleio-papachristoy-chatzipetroy-7594972", on: true },
  { kind: "tiktok", label: "TikTok", url: "https://www.tiktok.com/@psitopoleio.papachristou", on: true },
];

export const SITE_DEFAULTS = {
  links: DEFAULT_LINKS,

  heroTitle: "Κοντοσούβλι στα κάρβουνα, στο κέντρο των Τρικάλων",
  heroTitleEn: "Kontosouvli over charcoal, in the heart of Trikala",
  heroSub: "Οι σούβλες μας ψήνονται αργά και σωστά κάθε μέρα, με κρέατα από ντόπιους παραγωγούς.",
  heroSubEn: "Our spits turn slowly over the coals every day, with meat from local producers.",

  // Ανακοίνωση (λωρίδα πάνω σε όλες τις σελίδες)
  announcementOn: true,
  announcement: "Γιορτινό ωράριο: από 17 Δεκεμβρίου έως 7 Ιανουαρίου είμαστε ανοιχτά κάθε μέρα 12:00 – 00:00.",
  announcementEn: "Holiday hours: from 17 December to 7 January we are open every day 12:00 – 00:00.",
  announcementLink: "/kratisi",

  intro:
    "Καλώς ήρθατε στο Ψητοπωλείο Παπαχρήστου. Από το 2012 ψήνουμε κοντοσούβλι στα κάρβουνα — μοσχαρίσιο, χοιρινό, πρόβειο, κοτόπουλο, κοκορέτσι και εξοχικό — με κρέατα από ντόπιους παραγωγούς.\n\n" +
    "Στο κέντρο των Τρικάλων, στη γωνία Χατζηπέτρου και 25ης Μαρτίου, σας περιμένουμε για φαγητό με την παρέα και την οικογένεια.",
  introEn:
    "Welcome to Papachristou Grill House. Since 2012 we have been roasting kontosouvli over charcoal — beef, pork, lamb, chicken, kokoretsi and exochiko — with meat from local producers.\n\n" +
    "In the centre of Trikala, on the corner of Chatzipetrou and 25is Martiou, we look forward to welcoming you, your friends and your family.",

  story:
    "Η σούβλα για εμάς είναι υπόθεση οικογενειακή. Πολύ πριν έρθουμε στην πόλη, η οικογένειά μας έψηνε στο χωριό μας — εκεί μάθαμε πώς γυρίζει σωστά μια σούβλα και γιατί το καλό κρέας θέλει υπομονή.\n\n" +
    "Το 2012 ανοίξαμε το πρώτο μας κατάστημα στα Τρίκαλα, στην Ασκληπιού 56. Από τον Οκτώβριο του 2024 μας βρίσκετε στο κέντρο της πόλης, στη γωνία Χατζηπέτρου και 25ης Μαρτίου: ένας χώρος σύγχρονος, προσεγμένος και γεμάτος ζεστασιά, για όσους εκτιμούν την καλή ποιότητα και το φιλικό χαμόγελο από την πρώτη στιγμή.\n\n" +
    "Κάθε μέρα οι σούβλες μας ψήνονται αργά και σωστά, με εξαιρετικά κρέατα από ντόπιους παραγωγούς. Μοσχαρίσιο, χοιρινό, πρόβειο, κοτόπουλο, κοκορέτσι και εξοχικό — όλα μοσχοβολούν παράδοση και γνήσια ελληνική γεύση.",
  storyEn:
    "For us, the spit is a family affair. Long before we came to town, our family was grilling back in our village — that is where we learned how a spit should turn and why good meat needs patience.\n\n" +
    "In 2012 we opened our first shop in Trikala, at 56 Asklipiou Street. Since October 2024 you will find us in the city centre, on the corner of Chatzipetrou and 25is Martiou: a modern, cosy place for people who value good quality and a friendly smile.\n\n" +
    "Every day our spits roast slowly over charcoal, with excellent meat from local producers. Beef, pork, lamb, chicken, kokoretsi and exochiko — all with the taste of Greek tradition.",

  hours: [
    { days: "Δευτέρα – Πέμπτη", daysEn: "Monday – Thursday", time: "18:00 – 00:00" },
    { days: "Παρασκευή – Κυριακή", daysEn: "Friday – Sunday", time: "12:00 – 00:00" },
  ],
  hoursNote: "Γιορτές (17 Δεκεμβρίου – 7 Ιανουαρίου): καθημερινά 12:00 – 00:00",
  hoursNoteEn: "Holidays (17 December – 7 January): daily 12:00 – 00:00",

  reservation:
    "Για τραπέζι, ειδικά Παρασκευή έως Κυριακή και στις γιορτές, πάρτε μας ένα τηλέφωνο να σας κρατήσουμε θέση. Για παρέες και εκδηλώσεις μιλήστε μας από πριν.",
  reservationEn:
    "To book a table, especially Friday to Sunday and on holidays, give us a call and we will keep a place for you. For large groups and events, talk to us in advance.",

  gallery: [
    { src: "/site/souvles-fotia.jpg", alt: "Σούβλες πάνω από τη φωτιά", altEn: "Spits over the fire" },
    { src: "/site/kontosouvli.jpg", alt: "Κοντοσούβλι", altEn: "Kontosouvli" },
    { src: "/site/merida.jpg", alt: "Μερίδα με πατάτες", altEn: "A plate with fries" },
    { src: "/site/xoros.jpg", alt: "Ο χώρος μας", altEn: "Inside the restaurant" },
    { src: "/site/souvlakia-karvouna.jpg", alt: "Σουβλάκια στα κάρβουνα", altEn: "Souvlaki over charcoal" },
    { src: "/site/salata.jpg", alt: "Σαλάτα", altEn: "Salad" },
    { src: "/site/sxara.jpg", alt: "Η σχάρα", altEn: "The grill" },
    { src: "/site/eisodos.jpg", alt: "Η είσοδος το βράδυ", altEn: "The entrance at night" },
    { src: "/site/provio.jpg", alt: "Πρόβειο στη σούβλα", altEn: "Lamb on the spit" },
    { src: "/site/saganaki.jpg", alt: "Σαγανάκι", altEn: "Saganaki" },
    { src: "/site/kotopoulo-sxaras.jpg", alt: "Κοτόπουλο σχάρας", altEn: "Grilled chicken" },
    { src: "/site/exo.jpg", alt: "Τα τραπέζια έξω", altEn: "Tables outside" },
  ],

  // Αυτούσιες κριτικές από το Google { name, stars (1-5), text }
  reviews: [
    { name: "Christina Kalliara", stars: 5, date: "Νοέμβριος 2026", source: "Google", text: "Ένα πανέμορφο μαγαζί στο κέντρο της πόλης με εξαιρετικές γεύσεις,κρέατα πρώτης ποιότητας!! Χορταστικές μερίδες σε καλές τιμές! Ευγενικό προσωπικό!! Ευχαριστούμε πολύ την Ματίνα για την όμορφη υποδοχή και εξυπηρέτηση!!!" },
    { name: "tasos zorpmas", stars: 5, date: "Νοέμβριος 2026", source: "Google", text: "Πολύ ωραίες σούβλες. Σε εμένα μου άρεσαν όλα πρόβατο, μοσχάρι, χοιρινό και στην γυναίκα μου το πρόβατο" },
    { name: "dimitra aggelou", stars: 5, date: "Νοέμβριος 2026", source: "Google", text: "Ένα υπέροχο μαγαζί στο κέντρο\nΦανταστικό φαγητό , συστήνω του κοκορέτσι -του ονείρου -και την σαλάτα παστέλι.\nΟ Δημήτρης εξυπηρετικός ,φιλικός,ομιλητικός και χαμογελαστός .." },
    { name: "Niki Z", stars: 5, date: "Οκτώβριος 2026", source: "Google", text: "Τελευταία φορά είχα φάει πριν 12 χρόνια εδώ. Και όμως μετά από τόσα χρόνια το φαγητό παρέμεινε το ίδιο πεντανόστιμο!  Τόσο το προσωπικό όσο και ο ιδιοκτήτης ήταν εξαιρετικά φιλικοί και εξυπηρετικοί.\n\nΣίγουρα θα ξανάρθουμε!" },
    { name: "Mountain", stars: 5, date: "Οκτώβριος 2026", source: "Google", text: "Οτι έφαγα μου άρεσε και κυρίως το μοσχαρίσιο κοντοσουβλι και κοκορέτσι." },
    { name: "Μιχαλησ Χ", stars: 5, date: "Αύγουστος 2026", source: "Tripadvisor", text: "Πολύ συχνά ανεβαίνουμε Τρίκαλα και τρώμε στα Μαναβηκα. Πρώτη φορά στου Παπαχρηστου.6 άτομα. Μεριδεσ τεράστιες. Κοντοσουβλι κοτόπουλο και χοιρινό, μπριζόλα jumbo. Για δύο άτομα η κάθε μεριδα.Τέλεια ψημένα.Τα μισά περίπου τα πήραμε σπίτι πακέτο." },
    { name: "kiriaki k", stars: 5, date: "Ιούνιος 2026", source: "Google", text: "Τα 5 αστέρια είναι πολύ λίγα!!!Οι τιμές φαίνονται τσιμπημενες, αλλά οι μερίδες το δικαιολογούν!!!!Η ποσότητα είναι υπεραρκετή , πεντανόστιμα και η εξυπηρέτηση άψογη!!!!! Χίλια μπράβο!" },
    { name: "Sotiris Stergiou", stars: 4, date: "Μάιος 2026", source: "Google", text: "Καλό φαγητό,καλές μερίδες καλή εξυπηρέτηση,ευγενικές οι κοπέλες στο στο σέρβις το συστήνω ανεπιφύλακτα..." },
    { name: "Annie G.", stars: 4, date: "Δεκέμβριος 2025", source: "Google", text: "Είχε καλές γεύσεις,  ευγενικό προσωπικό,  τα ορεκτικά ήταν υπέροχα." },
    { name: "Γεωργια Π", stars: 5, date: "Απρίλιος 2025", source: "Tripadvisor", text: "Μακράν το καλύτερο ψητοπωλείο και δε μιλάω μόνο για τα Τρίκαλα αλλά οπουδήποτε έχουμε πάει για αντίστοιχο φαγητό!Άριστης ποιότητας κρέατα και υπέροχες σαλάτες!Μην παραλείψετε να δοκιμάσετε το εξοχικό!" },
    { name: "Trip55559368319", stars: 5, date: "Ιανουάριος 2025", source: "Tripadvisor", text: "Εξαιρετικό ψητοπωλείο. Θά έλεγα το καλύτερο στά Τρίκαλα . Μεγάλη ποικιλία σε ψητά όλα καλό ψημένα καί σωστά σερβιρισμένα. Το κατάστημα καθαρό καί άνετο. Όλοι οι εργαζόμενοι πρόθυμοι εξυπηρετικοί." },
    { name: "Δήμητρα Κ", stars: 5, date: "Νοέμβριος 2024", source: "Tripadvisor", text: "Τέλεια όλα τα κρέατα και γενικά υπέροχο φαγητό και άψογη εξυπηρέτηση! Πολύ φιλικό προσωπικό που αξίζει ανεπιφύλακτα να εμπιστευτείτε τις προτάσεις τους! Το έχω δοκιμάσει ήδη 2 φορές και σίγουρα θα το ξαναπροτιμήσω μόλις έχω την ευκαιρία να ξαναβρεθώ Τρίκαλα." },
  ],
  rating: "4,5",
  ratingCount: "614",
  taRating: "4,5",
  taCount: "25",
};

export function mergeSite(saved) {
  const m = { ...SITE_DEFAULTS, ...(saved || {}) };
  if (!Array.isArray(m.links) || !m.links.length) m.links = SITE_DEFAULTS.links;
  return m;
}

// Στοιχεία υπευθύνου επεξεργασίας για τη σελίδα «Προσωπικά δεδομένα» (/aporrito)
export const PRIVACY = {
  controller: "ΠΑΠΑΧΡΗΣΤΟΣ ΓΕΩΡΓΙΟΣ (Ψητοπωλείο Παπαχρήστου)",
  afm: "132811457",
  email: "", // συμπλήρωσε email επικοινωνίας για θέματα προσωπικών δεδομένων
  updated: "04/12/2026",
};

export const SHOP = {
  name: "Ψητοπωλείο Παπαχρήστου",
  nameEn: "Papachristou Grill House",
  phone: "2431600753",
  address: "Χατζηπέτρου & 25ης Μαρτίου, Τρίκαλα 421 00",
  addressEn: "Chatzipetrou & 25is Martiou, Trikala 421 00",
  site: "https://psitopoleiopapachristou.gr",
  instagram: "https://www.instagram.com/psitopoleiopapachristou_/",
  tiktok: "https://www.tiktok.com/@psitopoleio.papachristou",
  facebook: "https://www.facebook.com/grillpapachristouchatzipetrou/",
  maps: "https://www.google.com/maps?cid=11042967577431935052",
  mapEmbed: "https://www.google.com/maps?q=%CE%A8%CE%B7%CF%84%CE%BF%CF%80%CF%89%CE%BB%CE%B5%CE%AF%CE%BF+%CE%A0%CE%B1%CF%80%CE%B1%CF%87%CF%81%CE%AE%CF%83%CF%84%CE%BF%CF%85,+%CE%A4%CF%81%CE%AF%CE%BA%CE%B1%CE%BB%CE%B1&output=embed",
  googleReview: "https://search.google.com/local/writereview?placeid=ChIJpZHpr9UeWRMRTIj85oCAQJk",
  tripadvisor: "https://www.tripadvisor.com.gr/Restaurant_Review-g189506-d19268365-Reviews-Psitopoleio_Papachristou-Trikala_Trikala_Region_Thessaly.html",
  tripadvisorReview: "https://www.tripadvisor.com.gr/UserReviewEdit-g189506-d19268365",
  inspector: "Παπαχρήστος Γεώργιος",
  inspectorEn: "Georgios Papachristos",
};
