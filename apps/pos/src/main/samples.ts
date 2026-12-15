/**
 * Development catalogue until products sync down from Martly: real PSB Store listings copied from Martly
 * (prices, HSN/GST, Tamil names, images). The 200-prefix codes are PSB in-house barcodes.
 * Columns: barcode, name, Tamil name, HSN, GST %, price in paise, image path on Martly's CDN.
 */
export const IMAGE_CDN = "https://d6n8etyvzwcog.cloudfront.net/"

export type SampleRow = [string, string, string | null, string, number, number, string | null]

export const SAMPLE_PRODUCTS: SampleRow[] = [
  ["8901058847048", "Nestle Milkmaid Sweetened Condensed Milk 200g", "நெஸ்லே மில்க்மெய்ட் இனிப்பு சேர்த்த கண்டென்ஸ்டு பால் 200g", "0402", 5, 7200, "catalog/milkmaid-condensed-milk/200g/1.webp"],
  ["8901262252607", "Amul Fresh Paneer Block 200g", "அமுல் புதிய பன்னீர் பிளாக் 200g", "0406", 0, 8000, "catalog/amul-fresh-paneer/200g/1.webp"],
  ["2000000000015", "Ponni Boiled Rice 1kg", "பொன்னி புழுங்கல் அரிசி 1kg", "1006", 0, 6200, "catalog/generic/ponni-boiled-rice-03d7d394.webp"],
  ["2000000000046", "Chana Dal 1kg", "கடலைப் பருப்பு 1kg", "0713", 0, 9400, "catalog/generic/chana-dal-cd1e7f5b.webp"],
  ["2000000000022", "Sona Masoori Boiled Rice 5kg", "சோனா மசூரி புழுங்கல் அரிசி 5kg", "1006", 0, 33300, "catalog/generic/sona-masoori-boiled-rice-e67b8f90.webp"],
  ["2000000000039", "Moong Dal (Yellow) 1kg", "பாசிப் பருப்பு 1kg", "0713", 0, 13000, "catalog/generic/moong-dal-yellow-2567b22f.webp"],
  ["2000000000077", "PSB Sambar Powder 200g", null, "0910", 5, 5800, null],
  ["2000000000084", "PSB Cold Pressed Groundnut Oil 1L", null, "1508", 5, 24000, null],
  ["8904043901015", "Tata Salt Vacuum Evaporated Iodised Salt 1kg", "டாடா உப்பு வாக்குவம் எவாப்பரேட்டட் அயோடின் உப்பு 1kg", "2501", 0, 2800, "catalog/brands/tata-salt/tata-salt-vacuum-evaporated-iodised-salt-1kg-631a60fc.webp"],
  ["2000000000060", "Potato 1kg", "உருளைக்கிழங்கு 1kg", "0701", 0, 4200, "catalog/generic/potato-413c1e24.webp"],
  ["8909106098497", "Kissan Fresh Tomato Ketchup Pouch 85g", "கிசான் ஃப்ரெஷ் தக்காளி கெட்சப் பவுச் 85g", "2103", 5, 1000, "catalog/brands/kissan-hul/kissan-fresh-tomato-ketchup-pouch-85g-5b3b24da.webp"],
  ["2000000000053", "Onion (Big) 1kg", "பெரிய வெங்காயம் 1kg", "0703", 0, 4200, "catalog/generic/onion-big-cde4fc5f.webp"],
  ["8901063014459", "Britannia Vita Marie Gold Biscuits 150g", "பிரிட்டானியா வீட்டா மேரி கோல்ட் பிஸ்கட் 150g", "1905", 5, 2500, "catalog/shelf-photos/IMG_0201-56b21d8354.webp"],
  ["8906125250561", "Arcot Mani Mark Fine Peanut Cashew Burfi 100g", "ஆர்காட் மணி மார்க் ஃபைன் வேர்க்கடலை முந்திரி பர்ஃபி 100g", "2106", 5, 7500, "catalog/shelf-photos/IMG_6392-12a248575a.webp"],
  ["8901023034503", "Godrej Rizz Dishwash Gel 250ml", "காட்ரெஜ் ரிஸ் டிஷ்வாஷ் ஜெல் 250ml", "3402", 18, 4000, "catalog/shelf-photos/IMG_8263-96d94ca3c7.webp"],
  ["8901106112005", "Kleen Shave Shaving Cream 100g", "கிளீன் ஷேவ் ஷேவிங் கிரீம் 100g", "3307", 5, 4000, "catalog/shelf-photos/IMG_8936-821915e832.webp"],
  ["8906009531236", "RiteBite Yogurt Berry Nutrition Bar 35g", "ரைட்பைட் யோகர்ட் பெர்ரி நியூட்ரிஷன் பார் 35g", "2106", 5, 4500, "catalog/shelf-photos/IMG_6758-3adfd5722f.webp"],
  ["8901057200523", "Kangaro Paper Punch DP-52 1 pc", "கங்காரோ பேப்பர் பஞ்ச் DP-52 1 pc", "9017", 18, 11200, "catalog/shelf-photos/IMG_7213-4a0212e01e.webp"],
  ["8901324059137", "Apsara Exercise Notebook Double Line 92 pages", "அப்சரா எக்சர்சைஸ் நோட்டுப் புத்தகம் (இரட்டைக் கோடு) 92 pages", "4820", 0, 2200, "catalog/shelf-photos/IMG_7542-2e2e16f984.webp"],
  ["8901180160312", "Faber-Castell Tri Grip Brush Round Size 3 10 pcs", "ஃபேபர்-காஸ்டெல் ட்ரை கிரிப் பிரஷ் ரவுண்ட் சைஸ் 3 10 pcs", "9603", 18, 15000, "catalog/shelf-photos/IMG_8695-c9628ab424.webp"],
  ["8901523112213", "Citrus Plus Dishwash Bar Saver Pack 2 x 80g", "சிட்ரஸ் பிளஸ் டிஷ்வாஷ் பார் சேவர் பேக் 2 x 80g", "3401", 18, 1000, "catalog/shelf-photos/IMG_8297-3a360757d7.webp"],
  ["8901063367258", "Britannia 50-50 Maska Chaska Biscuits 40.5g", "பிரிட்டானியா 50-50 மஸ்கா சாஸ்கா பிஸ்கட் 40.5g", "1905", 5, 1000, "catalog/shelf-photos/IMG_0249-0e10b4c5c5.webp"],
  ["8901399088124", "Glucovita Bolts Immunity Orange Flavour 18g", "குளுக்கோவிட்டா போல்ட்ஸ் இம்யூனிட்டி ஆரஞ்சு சுவை 18g", "1704", 5, 1000, "catalog/shelf-photos/IMG_6412-fbf0a13404.webp"],
  ["8901396395003", "Dettol Antiseptic Liquid 250ml", "டெட்டால் கிருமிநாசினி திரவம் 250ml", "5601", 5, 14000, "catalog/brands/dettol-reckitt/dettol-antiseptic-liquid-250ml-6e517dba.webp"],
  ["8901023019371", "HIT Rat & Mouse Glue Pad - Jumbo 3 pcs", "ஹிட் எலி & சுண்டெலி பசை பேட் - ஜம்போ 3 pcs", "3808", 18, 36000, "catalog/brands/hit-godrej/hit-rat-mouse-glue-pad-jumbo-3-pcs-8d938467.webp"],
  ["8906031880050", "Rajam Sukku Malli Powder 250g", "ராஜம் சுக்கு மல்லி பவுடர் 250g", "2101 11", 5, 11600, "catalog/shelf-photos/BA_0129-2c04f9b8ec.webp"],
  ["8906112662582", "True Elements Sunflower Raw Seeds 125g", "ட்ரூ எலிமென்ட்ஸ் சூரியகாந்தி பச்சை விதைகள் 125g", "1206", 5, 12000, "catalog/shelf-photos/IMG_8222-ca577e9f5c.webp"],
  ["8906014314527", "PORNA Chakki Atta 1kg", "போர்னா சக்கி ஆட்டா 1kg", "1101", 5, 7200, "catalog/shelf-photos/IMG_5351-bd04d77904.webp"],
  ["8901207033216", "Dabur Meswak Toothpaste 100g", "டாபர் மிஸ்வாக் பற்பசை 100g", "3306", 5, 6500, "catalog/brands/dabur/dabur-meswak-toothpaste-100g-7862f027.webp"],
  ["8901030855702", "Surf Excel Matic Front Load Liquid Detergent 1L", "சர்ஃப் எக்செல் மேட்டிக் ஃப்ரண்ட் லோடு சலவை திரவம் 1L", "3402", 18, 22000, "catalog/shelf-photos/IMG_9928-021097c536.webp"],
  ["8906030582993", "Nalaas Barnyard Millet 500g", "நலாஸ் குதிராவாலி 500g", "1008", 5, 14400, "catalog/shelf-photos/IMG_5426-1607abb29b.webp"],
  ["8901078935619", "Sri Krishna Seedless Dates 450g", "ஸ்ரீ கிருஷ்ணா சீட்லெஸ் டேட்ஸ் 450g", "0804", 5, 14200, "catalog/shelf-photos/IMG_8115-60f7b47bd7.webp"],
  ["8901450000706", "Pour Home Air Freshener Calming Rose 250ml", "பூர் ஹோம் ஏர் ஃப்ரெஷ்னர் கால்மிங் ரோஸ் 250ml", "3307", 18, 22000, "catalog/shelf-photos/IMG_6103-18a9e7b60d.webp"],
  ["8901216812680", "KS Spark Pocket Perfume 18ml", "கேஎஸ் ஸ்பார்க் பாக்கெட் பர்ஃபும் 18ml", "3303", 18, 7000, "catalog/shelf-photos/IMG_8157-d614c8bef2.webp"],
  ["8906118413089", "Plum 1% Retinol Face Serum With Bakuchiol 20ml", "பிளம் 1% ரெட்டினால் ஃபேஸ் சீரம் பகுச்சியோலுடன் 20ml", "3304", 18, 55000, "catalog/brands/plum/plum-1-retinol-face-serum-with-bakuchiol-20ml-68c8f571.webp"],
  ["8906125670475", "Mr. Gold Kachi Ghani Mustard Oil 1L", "மிஸ்டர் கோல்ட் கச்சி கானி கடுகு எண்ணெய் 1L", "1514", 5, 27000, "catalog/shelf-photos/IMG_5963-e4fc9ddeb8.webp"],
  ["8901238500039", "Kangaro School & Kids Scissors KS-120 120mm", "கங்காரோ ஸ்கூல் & கிட்ஸ் கத்தரிக்கோல் KS-120 120mm", "8213", 18, 5500, "catalog/shelf-photos/IMG_6776-d1e6ce8531.webp"],
  ["8901120141012", "Everyuth Naturals Exfoliating Walnut Scrub 50g", "எவரியூத் நேச்சுரல்ஸ் எக்ஸ்ஃபோலியேட்டிங் வால்நட் ஸ்க்ரப் 50g", "3304", 18, 9900, "catalog/brands/everyuth-naturals/everyuth-naturals-exfoliating-walnut-scrub-50g-d8296ad7.webp"],
  ["8904483200440", "River Plast Sanyo Cloth Clips 12 pcs", "ரிவர் பிளாஸ்ட் சன்யோ துணி கிளிப்புகள் 12 pcs", "3402", 18, 9000, "catalog/shelf-photos/IMG_7954-0419f52927.webp"],
  ["8901595862658", "Smith & Jones Ginger Garlic Paste 20g", "ஸ்மித் & ஜோன்ஸ் இஞ்சி பூண்டு விழுது 20g", "2103", 5, 500, "catalog/shelf-photos/BA_0081-d6e63e94cb.webp"],
  ["8901764175022", "Maaza Mango Drink 150ml", "மாசா மாம்பழ பானம் 150ml", "2202 99 21", 5, 1000, "catalog/shelf-photos/IMG_0358-1f6300178f.webp"],
  ["8901725001070", "Aashirvaad Double Roasted Suji Rava 500g", "ஆஷிர்வாத் டபுள் ரோஸ்டட் சுஜி ரவை 500g", "1103", 5, 5000, "catalog/shelf-photos/IMG_5369-aa75875a74.webp"],
  ["8906063090427", "Swamy Krishna Camphor 10 pcs", "ஸ்வாமி கிருஷ்ணா கற்பூரம் 10 pcs", "2914", 18, 6500, "catalog/shelf-photos/IMG_7797-1c76db170c.webp"],
  ["8902579000387", "Appy Apple Juice Drink 150ml", "அப்பி ஆப்பிள் ஜூஸ் பானம் 150ml", "2202 99 21", 5, 1000, "catalog/shelf-photos/IMG_0368-ad29591ad8.webp"],
  ["8901063325760", "Britannia Toastea Premium Bake Rusk 200g", "பிரிட்டானியா டோஸ்டியா பிரீமியம் பேக் ரஸ்க் 200g", "1905 40 00", 5, 4000, "catalog/shelf-photos/IMG_0169-6886fac1ac.webp"],
]
