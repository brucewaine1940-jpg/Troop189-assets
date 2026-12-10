// "Before you go" box for the Trailbook pages: who to call, where to check current conditions, where to book,
// and any closure. Loaded by trailbook-weekend.js on both trailbook.html and pack.html, so neither page or
// trailbook-data.js had to change. It adds the box to every trip card (any card with a "Done" checkbox) as the
// page draws it. To add or fix contact info, edit AG / CONTACT / STATUS below; the nightly health check reads
// this file too and tests every conditions and booking link.
// ---------- Before you go: who to call, where to check conditions, where to book (added Dec 2026) ----------
// AG = agencies and operators that run many places. Phone numbers were checked against each agency's own site in Dec 2026.
// CONTACT = each trip's agency (ag), plus its own phone / conditions link / booking link where it has one.
// STATUS = closures and warnings. s: "closed" | "check" | "seasonal". why = reason; opens = expected reopening; checked = when we last confirmed.
var RC="https://www.reservecalifornia.com/", RG="https://www.recreation.gov/";
var AG={
 anf:{name:"Angeles National Forest (HQ, Arcadia)",phone:"626-574-1613",cond:"https://www.fs.usda.gov/r05/angeles/conditions"},
 anf_sgr:{name:"Angeles NF – San Gabriel River Ranger District",phone:"626-335-1251",cond:"https://www.fs.usda.gov/r05/angeles/conditions"},
 anf_bigpines:{name:"Angeles NF – Big Pines Information Center (Wrightwood)",phone:"760-249-3504",cond:"https://www.fs.usda.gov/r05/angeles/conditions"},
 lp_pinos:{name:"Los Padres NF – Mt. Pinos Ranger District",phone:"661-245-3731 ext. 0",cond:"https://www.fs.usda.gov/r05/lospadres/conditions"},
 lp_ojai:{name:"Los Padres NF – Ojai Ranger District",phone:"805-646-4348",cond:"https://www.fs.usda.gov/r05/lospadres/conditions"},
 lp_lucia:{name:"Los Padres NF – Santa Lucia Ranger District",phone:"805-925-9538 ext. 0",cond:"https://www.fs.usda.gov/r05/lospadres/conditions"},
 sbnf_mill:{name:"San Bernardino NF – Mill Creek Visitor Center",phone:"909-382-2882",cond:"https://www.fs.usda.gov/r05/sanbernardino/conditions"},
 inyo_esivc:{name:"Eastern Sierra Interagency Visitor Center (Lone Pine)",phone:"760-876-6200",cond:"https://www.fs.usda.gov/r05/inyo/conditions"},
 inyo_bristle:{name:"Ancient Bristlecone Pine Forest Visitor Center",phone:"760-873-2500",cond:"https://www.fs.usda.gov/r05/inyo/conditions"},
 seq_kern:{name:"Sequoia NF – Kern River Ranger District",phone:"760-376-3781",cond:"https://www.fs.usda.gov/r05/sequoia/conditions"},
 seq_hume:{name:"Sequoia NF – Hume Lake Ranger District",phone:"559-338-2251",cond:"https://www.fs.usda.gov/r05/sequoia/conditions"},
 cnf_trabuco:{name:"Cleveland NF – Trabuco Ranger District",phone:"951-736-1811",cond:"https://www.fs.usda.gov/r05/cleveland/conditions"},
 samo:{name:"Santa Monica Mountains NRA (National Park Service)",phone:"805-370-2301",cond:"https://www.nps.gov/samo/planyourvisit/conditions.htm"},
 jotr:{name:"Joshua Tree National Park",phone:"760-367-5500",cond:"https://www.nps.gov/jotr/planyourvisit/conditions.htm"},
 jotr_camp:{name:"Joshua Tree NP – campgrounds & backpacking",phone:"760-367-5554",cond:"https://www.nps.gov/jotr/planyourvisit/conditions.htm"},
 chis:{name:"Channel Islands National Park",phone:"805-658-5730",cond:"https://www.nps.gov/chis/planyourvisit/conditions.htm"},
 moja:{name:"Mojave National Preserve",phone:"760-252-6100",cond:"https://www.nps.gov/moja/planyourvisit/conditions.htm"},
 deva:{name:"Death Valley National Park",phone:"760-786-3200",cond:"https://www.nps.gov/deva/planyourvisit/conditions.htm"},
 seki:{name:"Sequoia & Kings Canyon National Parks (recorded conditions line)",phone:"559-565-3341",cond:"https://www.nps.gov/seki/planyourvisit/conditions.htm"},
 pinn:{name:"Pinnacles National Park",phone:"831-389-4486",cond:"https://www.nps.gov/pinn/planyourvisit/conditions.htm"},
 manz:{name:"Manzanar National Historic Site",phone:"760-878-2194",cond:"https://www.nps.gov/manz/planyourvisit/conditions.htm"},
 depo:{name:"Devils Postpile National Monument (email is best)",phone:"",cond:"https://www.nps.gov/depo/planyourvisit/conditions.htm"},
 blm_barstow:{name:"BLM Barstow Field Office",phone:"760-252-6000",cond:"https://www.blm.gov/office/barstow-field-office"},
 blm_needles:{name:"BLM Needles Field Office",phone:"760-326-7000",cond:"https://www.blm.gov/office/needles-field-office"},
 blm_ridgecrest:{name:"BLM Ridgecrest Field Office",phone:"760-384-5400",cond:"https://www.blm.gov/office/ridgecrest-field-office"},
 blm_bishop:{name:"BLM Bishop Field Office",phone:"760-872-5000",cond:"https://www.blm.gov/office/bishop-field-office"},
 blm_psp:{name:"BLM Palm Springs–South Coast Field Office",phone:"760-833-7100",cond:"https://www.blm.gov/office/palm-springs-south-coast-field-office"},
 sp_malibu:{name:"Malibu Creek State Park",phone:"818-880-0367",cond:"https://www.parks.ca.gov/?page_id=614"},
 sp_leo:{name:"Leo Carrillo State Park",phone:"310-457-8144",cond:"https://www.parks.ca.gov/?page_id=616"},
 sp_mugu:{name:"Point Mugu State Park",phone:"310-457-8143",cond:"https://www.parks.ca.gov/?page_id=630"},
 sp_topanga:{name:"Topanga State Park",phone:"310-455-2465",cond:"https://www.parks.ca.gov/?page_id=629"},
 sp_saddleback:{name:"Saddleback Butte State Park",phone:"661-946-6092",cond:"https://www.parks.ca.gov/?page_id=618"},
 sp_poppy:{name:"Antelope Valley California Poppy Reserve",phone:"661-724-1180",cond:"https://www.parks.ca.gov/?page_id=627"},
 sp_channel:{name:"State Parks – Channel Coast District (Ventura)",phone:"805-585-1850",cond:"https://www.parks.ca.gov/?page_id=685"},
 sp_lapurisima:{name:"La Purísima Mission State Historic Park",phone:"805-733-3713",cond:"https://www.parks.ca.gov/?page_id=598"},
 sp_sanclemente:{name:"San Clemente State Beach",phone:"949-492-3156",cond:"https://www.parks.ca.gov/?page_id=646"},
 sp_perris:{name:"Lake Perris State Recreation Area",phone:"951-940-5600",cond:"https://www.parks.ca.gov/?page_id=651"},
 sp_silverwood:{name:"State Parks – Silverwood sector (Silverwood Lake & Mitchell Caverns)",phone:"760-389-2281",cond:"https://www.parks.ca.gov/?page_id=650"},
 sp_sanjac:{name:"Mt. San Jacinto State Park – Long Valley Ranger Station (trail conditions)",phone:"760-327-0222",cond:"https://www.parks.ca.gov/?page_id=636"},
 sp_anza:{name:"Anza-Borrego Desert State Park Visitor Center",phone:"760-767-4205",cond:"https://www.parks.ca.gov/?page_id=638"},
 sp_salton:{name:"Salton Sea State Recreation Area",phone:"760-393-3059",cond:"https://www.parks.ca.gov/?page_id=639"},
 sp_torrey:{name:"Torrey Pines State Natural Reserve",phone:"858-755-2063",cond:"https://www.parks.ca.gov/?page_id=657"},
 sp_crystal:{name:"Crystal Cove State Park",phone:"",cond:"https://www.parks.ca.gov/?page_id=644"},
 sp_palomar:{name:"Palomar Mountain State Park",phone:"",cond:"https://www.parks.ca.gov/?page_id=637"},
 la_vasquez:{name:"Vasquez Rocks Natural Area (LA County Parks)",phone:"661-268-0840",cond:"https://parks.lacounty.gov/vasquez-rocks-natural-area-and-nature-center/"},
 la_punchbowl:{name:"Devil's Punchbowl Natural Area (LA County Parks)",phone:"661-944-2743",cond:"https://parks.lacounty.gov/devils-punchbowl-natural-area-and-nature-center/"},
 sbnf_bigbear:{name:"San Bernardino NF – Big Bear Discovery Center",phone:"909-382-2790",cond:"https://www.fs.usda.gov/r05/sanbernardino/conditions"},
 sp_sanonofre:{name:"San Onofre State Beach",phone:"949-492-4872",cond:"https://www.parks.ca.gov/?page_id=647"},
 mrca:{name:"Mountains Recreation & Conservation Authority",phone:"323-221-9944",cond:"https://mrca.ca.gov/"},
 catalina:{name:"Two Harbors Visitor Services (Catalina camping)",phone:"310-510-4205",cond:"https://www.visitcatalinaisland.com/camping",book:"https://www.visitcatalinaisland.com/camping"},
 islandpackers:{name:"Island Packers (boats to the Channel Islands)",phone:"805-642-1393",cond:"https://islandpackers.com/",book:"https://islandpackers.com/"},
 sp_jpb:{name:"Julia Pfeiffer Burns State Park",phone:"831-667-1112",cond:"https://www.parks.ca.gov/?page_id=578"},
 yose_wild:{name:"Yosemite wilderness permit reservations (Yosemite Conservancy)",phone:"209-372-0740",cond:"https://www.nps.gov/yose/planyourvisit/conditions.htm",book:"https://www.recreation.gov/permits/445859"},
 stnf_shasta:{name:"Mount Shasta Ranger Station (climbing rangers)",phone:"530-926-4511",cond:"https://www.shastaavalanche.org/"},
 stnf_weaver:{name:"Weaverville Ranger Station (Trinity Alps)",phone:"530-623-2121",cond:"https://www.fs.usda.gov/r05/shasta-trinity/conditions"}
};
var CONTACT={
 // Angeles National Forest
 hoegees:{ag:"anf"},sprucegrove:{ag:"anf"},mtlowe:{ag:"anf"},millard:{ag:"anf"},gabrielino:{ag:"anf"},pyramid:{ag:"anf",book:RG},
 bridge:{ag:"anf_sgr"},baldy:{ag:"anf_sgr"},cucamonga:{ag:"anf_sgr"},
 bp:{ag:"anf_bigpines"},littlejimmy:{ag:"anf_bigpines"},bighorn:{ag:"anf_bigpines"},
 // Los Padres, San Bernardino, Inyo, Sequoia national forests
 chulavista:{ag:"lp_pinos"},matilija:{ag:"lp_ojai"},sespe:{ag:"lp_ojai"},coldwater:{ag:"lp_lucia"},
 gorgonio:{ag:"sbnf_mill"},highcreek:{ag:"sbnf_mill"},
 whitney:{ag:"inyo_esivc",book:"https://www.recreation.gov/permits/445860"},whitneybp:{ag:"inyo_esivc",book:"https://www.recreation.gov/permits/445860"},cottonwood:{ag:"inyo_esivc",book:"https://www.recreation.gov/permits/233262"},
 bristlecone:{ag:"inyo_bristle"},whitemtn:{ag:"inyo_bristle"},
 kern:{ag:"seq_kern",book:RG},boyden:{ag:"seq_hume"},
 // National parks
 grotto:{ag:"samo"},sandstone:{ag:"samo"},backbone:{ag:"samo"},trailwork:{ag:"samo"},
 jtclimb:{ag:"jotr"},lostpalms:{ag:"jotr"},sheeppass:{ag:"jotr_camp",book:RG},bstrail:{ag:"jotr_camp"},
 scorpion:{ag:"chis",book:RG},anacapa:{ag:"chis",book:RG},santarosa:{ag:"chis",book:RG},delnorte:{ag:"chis",book:RG},whales:{ag:"islandpackers"},
 kelso:{ag:"moja"},hitw:{ag:"moja",book:RG},lavatube:{ag:"moja"},deathvalley:{ag:"deva",book:RG},sequoia:{ag:"seki"},
 pinnacles:{ag:"pinn",book:RG},manzanar:{ag:"manz"},postpile:{ag:"depo"},
 // Bureau of Land Management
 owl:{ag:"blm_barstow"},afton:{ag:"blm_barstow"},amboy:{ag:"blm_needles"},trona:{ag:"blm_ridgecrest"},fossilfalls:{ag:"blm_ridgecrest"},burro:{ag:"blm_ridgecrest"},
 alabama:{ag:"blm_bishop"},ladder:{ag:"blm_psp"},
 // California State Parks
 malibucreek:{ag:"sp_malibu",book:RC},leo:{ag:"sp_leo",book:RC},sycamore:{ag:"sp_mugu",book:RC},musch:{ag:"sp_topanga"},saddleback:{ag:"sp_saddleback",book:RC},
 poppy:{ag:"sp_poppy"},emmawood:{ag:"sp_channel",book:RC},paintedcave:{ag:"sp_channel"},lapurisima:{ag:"sp_lapurisima"},sanclemente:{ag:"sp_sanclemente",book:RC},
 perris:{ag:"sp_perris",book:RC},silverwood:{ag:"sp_silverwood",book:RC},mitchell:{ag:"sp_silverwood"},sanjac:{ag:"sp_sanjac"},roundvalley:{ag:"sp_sanjac"},
 anza:{ag:"sp_anza",book:RC},salton:{ag:"sp_salton",book:RC},torrey:{ag:"sp_torrey"},crystalcove:{ag:"sp_crystal"},palomar:{ag:"sp_palomar",book:RC},
 // LA County, MRCA, Catalina
 vasquez:{ag:"la_vasquez"},punchbowl:{ag:"la_punchbowl"},escondido:{ag:"mrca"},munits:{ag:"mrca"},lariver:{ag:"mrca"},
 catalina:{ag:"catalina"},parsons:{ag:"catalina"},tct:{ag:"catalina"},
 // GLAAC handout additions (Dec 2026)
 eaglerock:{ag:"sp_topanga"},santiago:{ag:"cnf_trabuco"},holcomb:{ag:"sbnf_bigbear"},
 henninger:{ag:"anf"},mtlowecamp:{ag:"anf"},valleyforge:{ag:"anf"},westfork:{ag:"anf"},bearcanyon:{ag:"anf"},cooper:{ag:"anf"},cabinflat:{ag:"anf_bigpines"},silvermoc:{ag:"anf"},chilao:{ag:"anf"},
 sanonofre:{ag:"sp_sanonofre",book:RC},
 firestone:{who:"Firestone Scout Reservation (Greater LA Scouting)",phone:"714-257-9624"},
 trask:{who:"Trask Scout Reservation ranger (Greater LA Scouting)",phone:"626-358-5446"},
 backbay:{who:"Newport Bay Conservancy (tours leave from the Newport Aquatic Center)",book:"https://newportbay.org/education/kayak-tours/"},
 campsurf:{who:"YMCA Camp Surf",phone:"619-423-5850"},
 jpburns:{ag:"sp_jpb"},jmt:{ag:"yose_wild"},shasta:{ag:"stnf_shasta"},trinityalps:{ag:"stnf_weaver"},
 gcraft:{who:"Grand Canyon licensed river outfitters (list at NPS)",book:"https://home.nps.gov/grca/planyourvisit/river-concessioners.htm"},
 americanriver:{who:"Scout rafting outfitters on the South Fork (W.E.T., OARS, Raft California)",book:"https://raftwet.com/scouting-adventures/"},
 ciclavia:{who:"CicLAvia",cond:"https://www.ciclavia.org/"},
 finishride:{who:"Finish The Ride (LA River Ride)",book:"https://runsignup.com/Race/CA/LosAngeles/FTRGriffithPark"}
};
var STATUS={
 henninger:{s:"closed",opens:"2028",why:"The Forest Service's Eaton Fire closure (order 05-01-26-04) runs through Dec. 31, 2027",checked:"2026-12"},
 mtlowecamp:{s:"closed",opens:"2028",why:"The Forest Service's Eaton Fire closure (order 05-01-26-04) runs through Dec. 31, 2027",checked:"2026-12"},
 santiago:{s:"closed",why:"Holy Jim Trail is inside the Cleveland National Forest's Airport Fire burned-area closure; one recent report says it runs through May 26, 2027",checked:"2026-12"},
 cabinflat:{s:"closed",why:"The Forest Service lists the site closed; the access road is overgrown and not maintained",checked:"2026-12"},
 valleyforge:{s:"check",why:"Forest Service pages disagree on which approaches are open; call before going",checked:"2026-12"},
 silvermoc:{s:"check",why:"Open, but the stretch from Newcomb Saddle to West Fork was badly overgrown in a May 2026 report",checked:"2026-12"},
 torrey:{s:"closed",why:"State Parks closed the reserve to all visitors on Sept. 22, 2026",opens:"",checked:"2026-12"},
 jpburns:{s:"check",why:"A bridge project closes the main parking lot and McWay Falls overlook at times; Partington Cove trail is open",checked:"2026-12"}
};
// COORDS = latitude/longitude of the spot a group starts from (trailhead, parking or campground), used for the
// National Weather Service point forecast and a directions link. "at" says which spot it is.
var COORDS={
 eaglerock:{ll:[34.0934,-118.5880],at:"Trippet Ranch parking"},
 holcomb:{ll:[34.3053,-116.8772],at:"the pinnacles"},
 valleyforge:{ll:[34.2585,-118.1052],at:"Red Box trailhead"},
 westfork:{ll:[34.2585,-118.1052],at:"Red Box trailhead"},
 bearcanyon:{ll:[34.2661,-118.1469],at:"Switzer Picnic Area trailhead"},
 cooper:{ll:[34.3603,-117.9209],at:"the trail camp"},
 cabinflat:{ll:[34.3428,-117.7001],at:"the campground"},
 silvermoc:{ll:[34.1961,-118.0233],at:"Chantry Flat (west end)"},
 hoegees:{ll:[34.1961,-118.0233],at:"Chantry Flat trailhead"},
 sprucegrove:{ll:[34.1961,-118.0233],at:"Chantry Flat trailhead"},
 chilao:{ll:[34.3211,-118.0158],at:"the campground"},
 sanonofre:{ll:[33.4082,-117.5848],at:"San Mateo Campground"},
 jpburns:{ll:[36.1595,-121.6716],at:"the main parking area off Hwy 1"},
 jmt:{ll:[37.7320,-119.5577],at:"Happy Isles trailhead"},
 shasta:{ll:[41.3537,-122.2337],at:"Bunny Flat trailhead"},
 americanriver:{ll:[38.8007,-120.8916],at:"Coloma"},
 gcraft:{ll:[36.8653,-111.5868],at:"Lees Ferry launch"},
 trinityalps:{ll:[40.8866,-123.0247],at:"Canyon Creek trailhead"},
 finishride:{ll:[34.1487,-118.2820],at:"the Autry, Griffith Park"},
 tourfoothills:{ll:[34.0975,-117.6467],at:"start, 217 E A St, Upland"},
 // batch 2 (Dec 2026): approximate points for the forecast; "q" is what Google Maps searches for directions
 placeritacamp:{ll:[34.3772,-118.4672],at:"the nature center",q:"Placerita Canyon Nature Center"},
 emmawood:{ll:[34.2875,-119.3360],at:"the campground",q:"Emma Wood State Beach"},
 sanclemente:{ll:[33.4065,-117.6080],at:"the campground",q:"San Clemente State Beach Campground"},
 perris:{ll:[33.8600,-117.1700],at:"the park",q:"Lake Perris State Recreation Area"},
 roarsnore:{ll:[33.0975,-116.9956],at:"the park",q:"San Diego Zoo Safari Park"},
 sbzoo:{ll:[34.4195,-119.6660],at:"the zoo",q:"Santa Barbara Zoo"},
 seaworld:{ll:[32.7641,-117.2265],at:"the park",q:"SeaWorld San Diego"},
 teachingzoo:{ll:[34.2650,-118.8440],at:"the zoo",q:"America's Teaching Zoo, Moorpark College"},
 wildlifelc:{ll:[34.3164,-118.4570],at:"the center",q:"Wildlife Learning Center, Sylmar"},
 hatchery:{ll:[34.4080,-118.9180],at:"the hatchery",q:"Fillmore Fish Hatchery"},
 ostrich:{ll:[34.6050,-120.1660],at:"the farm",q:"OstrichLand USA, Solvang"},
 irvinerr:{ll:[33.7900,-117.7590],at:"Irvine Regional Park",q:"Irvine Park Railroad"},
 tanaka:{ll:[33.6560,-117.7580],at:"the farm",q:"Tanaka Farms, Irvine"},
 alpineslide:{ll:[34.2440,-116.8860],at:"the slide",q:"Alpine Slide at Magic Mountain, Big Bear Lake"},
 yeti:{ll:[34.3780,-117.6930],at:"Mountain High",q:"Yeti's Snow Play, Mountain High"},
 moaning:{ll:[38.0700,-120.4660],at:"the cavern",q:"Moaning Cavern Adventure Park"},
 monocanoe:{ll:[37.9430,-119.0270],at:"South Tufa / Navy Beach",q:"Navy Beach, Mono Lake"},
 bodie:{ll:[38.2120,-119.0110],at:"the park",q:"Bodie State Historic Park"},
 postpile:{ll:[37.6300,-119.0850],at:"the monument",q:"Devils Postpile National Monument"},
 bristlecone:{ll:[37.3860,-118.1790],at:"Schulman Grove",q:"Schulman Grove Visitor Center"},
 whitemtn:{ll:[37.5670,-118.2360],at:"the Barcroft gate trailhead",q:"White Mountain Peak Trailhead"},
 deathvalley:{ll:[36.4620,-116.8670],at:"Furnace Creek",q:"Furnace Creek Visitor Center"},
 valleyfire:{ll:[36.4300,-114.5130],at:"the visitor center",q:"Valley of Fire State Park Visitor Center"},
 hoover:{ll:[36.0160,-114.7370],at:"the visitor center",q:"Hoover Dam Visitor Center"},
 hearst:{ll:[35.6850,-121.1660],at:"the visitor center",q:"Hearst Castle Visitor Center"},
 launch:{ll:[34.6390,-120.4580],at:"Lompoc",q:"Lompoc, CA"},
 blackbird:{ll:[34.6080,-118.0870],at:"the airpark",q:"Blackbird Airpark, Palmdale"},
 vny:{ll:[34.2100,-118.4900],at:"the airport",q:"Van Nuys Airport"},
 seabee:{ll:[34.1640,-119.2070],at:"the museum",q:"US Navy Seabee Museum"},
 santarosa:{ll:[34.0000,-120.0450],at:"the island (boats leave Ventura Harbor)",q:"Island Packers, Ventura Harbor"},
 boyden:{ll:[36.8130,-118.8720],at:"the cavern",q:"Boyden Cavern"},
 mtbike:{ll:[34.2360,-116.8890],at:"Snow Summit",q:"Snow Summit, Big Bear Lake"},
 leopard:{ll:[32.8570,-117.2570],at:"La Jolla Shores",q:"La Jolla Shores"},
 cachuma:{ll:[34.5840,-119.9800],at:"the park",q:"Cachuma Lake Recreation Area"},
 casitas:{ll:[34.3900,-119.3360],at:"the park",q:"Lake Casitas Recreation Area"},
 silverwood:{ll:[34.2840,-117.3280],at:"the park",q:"Silverwood Lake State Recreation Area"},
 windwolves:{ll:[34.9800,-119.1700],at:"the preserve",q:"Wind Wolves Preserve"},
 pyramid:{ll:[34.7020,-118.8060],at:"Los Alamos Campground",q:"Los Alamos Campground, Pyramid Lake"},
 vasquez:{ll:[34.4880,-118.3220],at:"the park",q:"Vasquez Rocks Natural Area"},
 scorpion:{ll:[34.0490,-119.5560],at:"the island (boats leave Ventura Harbor)",q:"Island Packers, Ventura Harbor"},
 anacapa:{ll:[34.0160,-119.3640],at:"the island (boats leave Ventura Harbor)",q:"Island Packers, Ventura Harbor"},
 catalina:{ll:[33.4430,-118.4980],at:"Two Harbors (boats leave San Pedro)",q:"Catalina Express, San Pedro"},
 catdive:{ll:[33.3480,-118.3250],at:"Avalon",q:"Casino Point Dive Park, Avalon"},
 lami:{ll:[33.7150,-118.2780],at:"the marina",q:"Los Angeles Maritime Institute"},
 oceaninst:{ll:[33.4600,-117.7050],at:"the institute",q:"Ocean Institute, Dana Point"},
 iowa:{ll:[33.7420,-118.2770],at:"the ship",q:"Battleship USS Iowa Museum"},
 mdr:{ll:[33.9700,-118.4560],at:"Marina del Rey",q:"Marina del Rey Sportfishing"},
 lariver:{ll:[34.1690,-118.4800],at:"the Sepulveda Basin",q:"Sepulveda Basin Recreation Area"},
 kern:{ll:[35.7500,-118.4250],at:"Kernville",q:"Kernville, CA"},
 bp:{ll:[34.3730,-117.7520],at:"Vincent Gap",q:"Vincent Gap Trailhead"},
 stoney:{ll:[34.2700,-118.6000],at:"the park",q:"Stoney Point Park"},
 jtclimb:{ll:[34.0160,-116.1660],at:"Hidden Valley",q:"Hidden Valley Campground, Joshua Tree"},
 sheeppass:{ll:[33.9990,-116.1220],at:"the campground",q:"Sheep Pass Group Campground"},
 sanjac:{ll:[33.8130,-116.6380],at:"the tram's Mountain Station",q:"Palm Springs Aerial Tramway"},
 bridge:{ll:[34.2380,-117.7660],at:"the East Fork trailhead",q:"Heaton Flat Trailhead"},
 ladder:{ll:[33.6130,-116.0350],at:"the trailhead",q:"Ladder Canyon Trailhead, Mecca"},
 trona:{ll:[35.6180,-117.3680],at:"the pinnacles",q:"Trona Pinnacles"},
 fossilfalls:{ll:[35.9700,-117.9090],at:"the trailhead",q:"Fossil Falls"},
 burro:{ll:[35.3220,-117.6650],at:"the tunnel",q:"Burro Schmidt Tunnel"},
 owl:{ll:[35.0090,-117.0270],at:"the campground",q:"Owl Canyon Campground"},
 afton:{ll:[35.0400,-116.3830],at:"the campground",q:"Afton Canyon Campground"},
 kelso:{ll:[34.9070,-115.7220],at:"the trailhead",q:"Kelso Dunes Trailhead"},
 hitw:{ll:[35.0440,-115.3970],at:"the visitor center",q:"Hole-in-the-Wall Visitor Center"},
 lavatube:{ll:[35.2130,-115.7530],at:"the lava tube",q:"Mojave Lava Tube"},
 mitchell:{ll:[34.9430,-115.5130],at:"the caverns",q:"Mitchell Caverns"},
 amboy:{ll:[34.5440,-115.7900],at:"the crater",q:"Amboy Crater"},
 sharktooth:{ll:[35.4300,-118.9200],at:"the quarry",q:"Ernst Quarries, Shark Tooth Hill"},
 earlyman:{ll:[34.9480,-116.7030],at:"the site",q:"Calico Early Man Site"},
 petro:{ll:[35.6200,-117.6720],at:"the Maturango Museum (tours start here)",q:"Maturango Museum, Ridgecrest"},
 calico:{ll:[34.9490,-116.8650],at:"the town",q:"Calico Ghost Town"},
 randsburg:{ll:[35.3690,-117.6570],at:"the town",q:"Randsburg, CA"},
 tejon:{ll:[34.8730,-118.8950],at:"the park",q:"Fort Tejon State Historic Park"},
 rileys:{ll:[34.0490,-116.9630],at:"the farm",q:"Riley's Farm, Oak Glen"},
 paintedcave:{ll:[34.5045,-119.7870],at:"the cave",q:"Chumash Painted Cave State Historic Park"},
 placerita:{ll:[34.3760,-118.4600],at:"the park",q:"Oak of the Golden Dream"},
 avim:{ll:[34.6490,-117.8290],at:"the museum",q:"Antelope Valley Indian Museum"},
 mtlowe:{ll:[34.1990,-118.1280],at:"the Sam Merrill trailhead",q:"Cobb Estate trailhead, Altadena"},
 glider:{ll:[34.4860,-117.8240],at:"Crystal Airport",q:"Crystal Airport, Llano"},
 pof:{ll:[33.9810,-117.6370],at:"the museum",q:"Planes of Fame Air Museum, Chino"},
 mtwilson:{ll:[34.2240,-118.0570],at:"the observatory",q:"Mount Wilson Observatory"},
 jpl:{ll:[34.2010,-118.1710],at:"JPL",q:"NASA Jet Propulsion Laboratory"},
 endeavour:{ll:[34.0160,-118.2860],at:"the science center",q:"California Science Center"},
 columbia:{ll:[33.9270,-118.1210],at:"the center",q:"Columbia Memorial Space Center"},
 scrm:{ll:[33.8240,-117.2170],at:"the museum",q:"Southern California Railway Museum"},
 loop:{ll:[35.2010,-118.5420],at:"the overlook",q:"Tehachapi Loop"},
 horse:{ll:[34.1560,-118.2850],at:"the stables",q:"Griffith Park Horse Rental"},
 wolf:{ll:[34.4230,-116.9500],at:"the sanctuary",q:"Wolf Mountain Sanctuary"},
 monarchs:{ll:[34.4300,-119.8780],at:"Ellwood Mesa",q:"Ellwood Mesa Monarch Grove"},
 eaglecruise:{ll:[34.5840,-119.9800],at:"the marina",q:"Cachuma Lake Recreation Area"},
 livingdesert:{ll:[33.6990,-116.3750],at:"the zoo",q:"The Living Desert Zoo and Gardens"},
 chulavista:{ll:[34.8220,-119.1130],at:"the Chula Vista parking area",q:"Chula Vista Campground, Mount Pinos"},
 snowsummit:{ll:[34.2360,-116.8890],at:"Snow Summit",q:"Snow Summit, Big Bear Lake"},
 sycamore:{ll:[34.0730,-119.0150],at:"the campground",q:"Sycamore Canyon Campground, Point Mugu"},
 leo:{ll:[34.0450,-118.9340],at:"the park",q:"Leo Carrillo State Park"},
 malibucreek:{ll:[34.0960,-118.7310],at:"the park",q:"Malibu Creek State Park"},
 musch:{ll:[34.0930,-118.5880],at:"Trippet Ranch",q:"Trippet Ranch, Topanga State Park"},
 saddleback:{ll:[34.6800,-117.8140],at:"the park",q:"Saddleback Butte State Park"},
 whitewater:{ll:[33.9890,-116.6560],at:"the preserve",q:"Whitewater Preserve"},
 palomar:{ll:[33.3560,-116.8640],at:"the observatory",q:"Palomar Observatory"},
 anza:{ll:[33.2560,-116.4060],at:"the visitor center",q:"Anza-Borrego Desert State Park Visitor Center"},
 alabama:{ll:[36.6100,-118.1250],at:"the Arch Loop trailhead",q:"Mobius Arch Trailhead, Alabama Hills"},
 manzanar:{ll:[36.7280,-118.1550],at:"the site",q:"Manzanar National Historic Site"},
 sequoia:{ll:[36.5870,-118.8270],at:"Crystal Cave",q:"Crystal Cave, Sequoia National Park"},
 salton:{ll:[33.5070,-115.9170],at:"the Salton Sea park",q:"Salton Sea State Recreation Area"},
 crystalcove:{ll:[33.5730,-117.8400],at:"the park",q:"Crystal Cove State Park"},
 midway:{ll:[32.7137,-117.1751],at:"the ship",q:"USS Midway Museum"},
 aquarium:{ll:[33.7620,-118.1970],at:"the aquarium",q:"Aquarium of the Pacific"},
 bolsa:{ll:[33.7000,-118.0450],at:"the reserve",q:"Bolsa Chica Ecological Reserve"},
 reagan:{ll:[34.2590,-118.8200],at:"the library",q:"Ronald Reagan Presidential Library"},
 lapurisima:{ll:[34.6700,-120.4220],at:"the mission",q:"La Purisima Mission State Historic Park"},
 tarpits:{ll:[34.0630,-118.3550],at:"the museum",q:"La Brea Tar Pits"},
 griffith:{ll:[34.1184,-118.3004],at:"the observatory",q:"Griffith Observatory"},
 traveltown:{ll:[34.1500,-118.3070],at:"the museum",q:"Travel Town Museum"},
 punchbowl:{ll:[34.4140,-117.8590],at:"the park",q:"Devil's Punchbowl Natural Area"},
 poppy:{ll:[34.7250,-118.3970],at:"the reserve",q:"Antelope Valley California Poppy Reserve"},
 underwood:{ll:[34.2850,-118.8560],at:"the farm",q:"Underwood Family Farms, Moorpark"},
 morongo:{ll:[34.0400,-116.5790],at:"the preserve",q:"Big Morongo Canyon Preserve"},
 getty:{ll:[34.0780,-118.4740],at:"the museum",q:"Getty Center"},
 ifly:{ll:[34.1360,-118.3540],at:"Universal CityWalk",q:"iFLY Hollywood"},
 marinemammal:{ll:[33.7150,-118.2950],at:"the center",q:"Marine Mammal Care Center, San Pedro"},
 ptvicente:{ll:[33.7430,-118.4110],at:"the interpretive center",q:"Point Vicente Interpretive Center"},
 wolfcenter:{ll:[33.0790,-116.6020],at:"Julian",q:"California Wolf Center, Julian"},
 alpinezoo:{ll:[34.2386,-116.8913],at:"the zoo",q:"Big Bear Alpine Zoo"},
 birch:{ll:[32.8660,-117.2510],at:"the aquarium",q:"Birch Aquarium at Scripps"},
 yanks:{ll:[33.9760,-117.6320],at:"the museum",q:"Yanks Air Museum, Chino"},
 printing:{ll:[33.8317,-118.2817],at:"Carson",q:"International Printing Museum, Carson"},
 rubel:{ll:[34.1380,-117.8650],at:"Glendora",q:"Rubel Castle, Glendora"},
 jurupa:{ll:[33.9910,-117.4590],at:"the center",q:"Jurupa Mountains Discovery Center"},
 westsci:{ll:[33.6900,-117.0310],at:"the museum",q:"Western Science Center, Hemet"},
 queenmary:{ll:[33.7530,-118.1900],at:"the ship",q:"Queen Mary, Long Beach"},
 lanevictory:{ll:[33.7230,-118.2700],at:"the ship",q:"SS Lane Victory, San Pedro"},
 leonis:{ll:[34.1560,-118.6380],at:"the museum",q:"Leonis Adobe Museum"},
 uclamac:{ll:[33.9750,-118.4480],at:"the center",q:"UCLA Marina Aquatic Center"},
 bolsarest:{ll:[33.7000,-118.0450],at:"the reserve",q:"Bolsa Chica Ecological Reserve"},
 marchfield:{ll:[33.8810,-117.2620],at:"the museum",q:"March Field Air Museum"},
 redrock:{ll:[35.3720,-117.9930],at:"the park",q:"Red Rock Canyon State Park"},
 carrizo:{ll:[35.1900,-119.8630],at:"the Goodwin Education Center",q:"Goodwin Education Center, Carrizo Plain"},
 dvtower:{ll:[32.6630,-116.1080],at:"the tower",q:"Desert View Tower, Jacumba"},
 sdmaritime:{ll:[32.7200,-117.1730],at:"the museum",q:"Maritime Museum of San Diego"},
 pointdume:{ll:[34.0010,-118.8060],at:"the beach",q:"Point Dume State Beach"},
 rocketry:{ll:[34.5100,-116.9500],at:"the dry lake",q:"Lucerne Dry Lake"},
 pinnacles:{ll:[36.4930,-121.1460],at:"the East Entrance",q:"Pinnacles National Park East Entrance"},
 munits:{ll:[34.2060,-118.6510],at:"El Escorpion Park",q:"El Escorpion Park, West Hills"},
 paradise:{ll:[34.2190,-118.9040],at:"Wildwood Park",q:"Wildwood Regional Park"},
 millard:{ll:[34.2160,-118.1460],at:"the trailhead",q:"Millard Campground"},
 escondido:{ll:[34.0244,-118.7605],at:"the trailhead",q:"Escondido Canyon Park"},
 grotto:{ll:[34.1100,-118.9370],at:"Circle X Ranch",q:"Circle X Ranch"},
 dominator:{ll:[33.7735,-118.4205],at:"the trailhead",q:"Shipwreck of the Dominator trailhead"},
 tahquitz:{ll:[33.8040,-116.5570],at:"the visitor center",q:"Tahquitz Canyon Visitor Center"},
 blackcanyon:{ll:[35.8710,-114.6610],at:"Willow Beach",q:"Willow Beach Marina"},
 biolum:{ll:[33.4600,-117.6990],at:"Dana Point Harbor",q:"Dana Point Harbor"},
 cafsocal:{ll:[34.2140,-119.0820],at:"the museum",q:"Commemorative Air Force Museum, Camarillo"},
 wmof:{ll:[33.8020,-118.3380],at:"the museum",q:"Western Museum of Flight, Torrance"},
 lyon:{ll:[33.6800,-117.8630],at:"the museum",q:"Lyon Air Museum"},
 psam:{ll:[33.8240,-116.5050],at:"the museum",q:"Palm Springs Air Museum"},
 sdasm:{ll:[32.7270,-117.1540],at:"the museum",q:"San Diego Air and Space Museum"},
 rocky:{ll:[34.2775,-118.6413],at:"the trailhead",q:"Rocky Peak Trailhead, Simi Valley"},
 hollysign:{ll:[34.1184,-118.3004],at:"Griffith Observatory",q:"Griffith Observatory"},
 sandstone:{ll:[34.1200,-118.9310],at:"the trailhead",q:"Sandstone Peak Trailhead"},
 bighorn:{ll:[34.3730,-117.7520],at:"Vincent Gap",q:"Vincent Gap Trailhead"},
 lostpalms:{ll:[33.7290,-115.8110],at:"Cottonwood Spring",q:"Cottonwood Spring, Joshua Tree"},
 ojaitrail:{ll:[34.4480,-119.2440],at:"Ojai",q:"Ojai Valley Trail, Ojai"},
 baldy:{ll:[34.2680,-117.6270],at:"Manker Flats",q:"Manker Flats, Mount Baldy"},
 cucamonga:{ll:[34.2210,-117.6280],at:"the trailhead",q:"Icehouse Canyon Trailhead"},
 gorgonio:{ll:[34.0820,-116.8920],at:"the trailhead",q:"Vivian Creek Trailhead"},
 whitney:{ll:[36.5870,-118.2400],at:"Whitney Portal",q:"Whitney Portal"},
 sespe:{ll:[34.5860,-119.1660],at:"the Piedra Blanca trailhead",q:"Piedra Blanca Trailhead"},
 tct:{ll:[33.3440,-118.3270],at:"Avalon",q:"Avalon, Catalina Island"},
 backbone:{ll:[34.0540,-118.5130],at:"Will Rogers (east end)",q:"Will Rogers State Historic Park"},
 u_hollywood:{ll:[34.1016,-118.3387],at:"the start",q:"Hollywood/Highland Station"},
 u_dtla:{ll:[34.0560,-118.2365],at:"Union Station",q:"Union Station, Los Angeles"},
 u_beach:{ll:[34.0100,-118.4960],at:"the start",q:"Santa Monica Pier"},
 u_pasadena:{ll:[34.1610,-118.1670],at:"the Rose Bowl",q:"Rose Bowl Stadium"},
 u_longbeach:{ll:[33.7650,-118.1890],at:"the start",q:"Shoreline Village, Long Beach"},
 u_stairs:{ll:[34.0870,-118.2700],at:"Silver Lake",q:"Silver Lake Reservoir"},
 r_gline:{ll:[34.2533,-118.5990],at:"Chatsworth Station",q:"Chatsworth Station"},
 r_beach:{ll:[34.0100,-118.4960],at:"the pier",q:"Santa Monica Pier"},
 r_ojai:{ll:[34.4480,-119.2440],at:"Ojai",q:"Ojai Valley Trail, Ojai"},
 matilija:{ll:[34.5150,-119.3800],at:"the trailhead",q:"Matilija Trailhead"},
 coldwater:{ll:[34.7720,-119.9310],at:"Nira Campground",q:"Nira Campground"},
 littlejimmy:{ll:[34.3520,-117.8510],at:"Islip Saddle",q:"Islip Saddle"},
 parsons:{ll:[33.4430,-118.4980],at:"Two Harbors (boats leave San Pedro)",q:"Catalina Express, San Pedro"},
 delnorte:{ll:[34.0200,-119.6840],at:"Prisoners Harbor (boats leave Ventura Harbor)",q:"Island Packers, Ventura Harbor"},
 bstrail:{ll:[34.0860,-116.1740],at:"the trailhead",q:"Boy Scout Trailhead, Joshua Tree"},
 roundvalley:{ll:[33.8130,-116.6380],at:"the tram's Mountain Station",q:"Palm Springs Aerial Tramway"},
 highcreek:{ll:[34.0820,-116.8920],at:"the trailhead",q:"Vivian Creek Trailhead"},
 cottonwood:{ll:[36.4530,-118.1700],at:"the trailhead",q:"Cottonwood Lakes Trailhead"},
 whitneybp:{ll:[36.5870,-118.2400],at:"Whitney Portal",q:"Whitney Portal"},
 sepbirds:{ll:[34.1750,-118.4950],at:"the reserve",q:"Sepulveda Basin Wildlife Reserve"},
 fedcourt:{ll:[34.0530,-118.2450],at:"the courthouse",q:"First Street U.S. Courthouse"},
 debsrestore:{ll:[34.0960,-118.1980],at:"the park",q:"Ernest E. Debs Regional Park"},
 stopbleed:{ll:[34.0980,-118.2900],at:"the hospital",q:"Children's Hospital Los Angeles"},
 santiago:{ll:[33.6770,-117.5170],at:"the Holy Jim trailhead",q:"Holy Jim Trailhead"},
 henninger:{ll:[34.1950,-118.0890],at:"Eaton Canyon",q:"Eaton Canyon Nature Center"},
 mtlowecamp:{ll:[34.1990,-118.1280],at:"the Sam Merrill trailhead",q:"Cobb Estate trailhead, Altadena"},
 firestone:{ll:[33.9690,-117.7770],at:"the reservation",q:"Firestone Scout Reservation"},
 trask:{ll:[34.1736,-117.9862],at:"the reservation",q:"Trask Scout Reservation"},
 backbay:{ll:[33.6170,-117.8930],at:"the Newport Aquatic Center",q:"Newport Aquatic Center"},
 campsurf:{ll:[32.5800,-117.1330],at:"the camp",q:"YMCA Camp Surf"}
};
// PLACES = the "Before you go" box for cards on the Camps, Big Summers, City Explorer and Behind the Scenes tabs.
// Keyed by the card's exact name. Phones are council main lines (verified Dec 2026); museums use their own site.
var PLACES={
 "Camp Josepho":{who:"Western LA County Council (camp reservations)",phone:"818-785-8700",ll:[34.0890,-118.5320],at:"the camp",q:"Camp Josepho, Pacific Palisades"},
 "D-Bar-A Ranch Hand":{who:"Michigan Crossroads Council",ll:[42.9500,-83.3000],at:"D-Bar-A Scout Ranch",q:"D-Bar-A Scout Ranch, Metamora MI"},
 "Louisiana Swamp Base":{who:"Evangeline Area Council",ll:[30.3100,-91.7900],at:"the Atchafalaya Basin",q:"Henderson, LA"},
 "Camp Meriwether Frontiersman":{who:"Cascade Pacific Council",ll:[45.2500,-123.9600],at:"the camp",q:"Camp Meriwether, Cloverdale OR"},
 "Goshen Lenhok'sin High Adventure":{who:"National Capital Area Council",ll:[37.9500,-79.5300],at:"Goshen Scout Reservation",q:"Goshen Scout Reservation, Goshen VA"},
 "Maine High Adventure":{who:"Katahdin Area Council",ll:[46.1700,-68.8200],at:"the base near Baxter State Park",q:"Maine High Adventure Base, Matagamon"},
 "Camp Emerald Bay":{who:"Western LA County Council (camp registration)",phone:"818-785-8700",ll:[33.465,-118.517],at:"the camp (boats leave San Pedro)",q:"Catalina Express, San Pedro"},
 "Camp Cherry Valley":{site:"https://greaterlascouting.org/",who:"Greater LA Scouting (council office)",phone:"213-413-4400",ll:[33.452,-118.51],at:"the camp (boats leave San Pedro)",q:"Catalina Express, San Pedro"},
 "Camp Tahquitz":{who:"Orange County Council (camp registration)",phone:"714-546-4990",ll:[34.118,-116.994],at:"the camp",q:"Camp Tahquitz, Angelus Oaks"},
 "Camp Emerson":{who:"California Inland Empire Council",phone:"909-793-2463",ll:[33.76,-116.7],at:"the camp",q:"Camp Emerson, Idyllwild"},
 "Mataguay Scout Ranch":{who:"San Diego-Imperial Council",ll:[33.26,-116.68],at:"the ranch",q:"Mataguay Scout Ranch, Santa Ysabel"},
 "Camp Whitsett":{who:"Western LA County Council (camp registration)",phone:"818-785-8700",ll:[35.897,-118.493],at:"the camp",q:"Camp Whitsett, Sequoia National Forest"},
 "Camp Chawanakee":{who:"Sequoia Council",ll:[37.115,-119.29],at:"the camp",q:"Camp Chawanakee, Shaver Lake"},
 "Camp Oljato":{who:"Pacific Skyline Council",ll:[37.235,-119.18],at:"the camp",q:"Camp Oljato, Huntington Lake"},
 "Camp Wolfeboro":{who:"Golden Gate Area Council",ll:[38.48,-120.03],at:"the camp",q:"Camp Wolfeboro"},
 "Camp Geronimo":{who:"Grand Canyon Council",ll:[34.4,-111.27],at:"the camp",q:"Camp Geronimo, Payson AZ"},
 "Newport Sea Base":{who:"Orange County Council",phone:"714-546-4990",ll:[33.617,-117.905],at:"the base",q:"Newport Sea Base"},
 "Hubert Eaton Scout Reservation (Camp Big Horn)":{site:"https://greaterlascouting.org/",who:"Greater LA Scouting (council office)",phone:"213-413-4400",ll:[34.249,-117.18],at:"the camp",q:"Hubert Eaton Scout Reservation"},
 "Camp Fiesta Island":{site:"https://www.sdicscouting.org/",who:"San Diego-Imperial Council",ll:[32.778,-117.22],at:"the camp",q:"Fiesta Island Youth Aquatic Center"},
 "Camp Buffalo Bill":{who:"Adventure West Council",ll:[44.46,-109.63],at:"the camp",q:"Camp Buffalo Bill, Wyoming"},
 "Philmont Rayado":{who:"Philmont Scout Ranch",ll:[36.438,-104.95],at:"base camp",q:"Philmont Scout Ranch"},
 "Philmont Ranch Hands":{who:"Philmont Scout Ranch",ll:[36.438,-104.95],at:"base camp",q:"Philmont Scout Ranch"},
 "Philmont Cavalcade":{who:"Philmont Scout Ranch",ll:[36.438,-104.95],at:"base camp",q:"Philmont Scout Ranch"},
 "Northern Tier Okpik Dog Sledding":{who:"Northern Tier",ll:[47.93,-91.85],at:"the base",q:"Northern Tier High Adventure, Ely MN"},
 "Summit New River Experience":{who:"The Summit Bechtel Reserve",ll:[37.92,-81.13],at:"the base",q:"Summit Bechtel Reserve"},
 "Camp Melita Island":{who:"Montana Council",ll:[47.87,-114.19],at:"the island",q:"Melita Island, Flathead Lake"},
 "Emerald Bay Rugged C":{who:"Western LA County Council (camp registration)",phone:"818-785-8700",ll:[33.465,-118.517],at:"the camp (boats leave San Pedro)",q:"Catalina Express, San Pedro"},
 "Mataguay aviation":{who:"San Diego-Imperial Council",ll:[33.26,-116.68],at:"the ranch",q:"Mataguay Scout Ranch, Santa Ysabel"},
 "Emerson Hylanders":{who:"California Inland Empire Council",phone:"909-793-2463",ll:[33.76,-116.7],at:"the camp",q:"Camp Emerson, Idyllwild"},
 "Natural History Museum of LA County":{ll:[34.017,-118.289],at:"the museum",q:"Natural History Museum of Los Angeles County"},
 "Autry Museum of the American West":{ll:[34.1487,-118.282],at:"the museum",q:"Autry Museum of the American West"},
 "Audubon Center at Debs Park":{ll:[34.096,-118.198],at:"the center",q:"Audubon Center at Debs Park"},
 "TreePeople at Coldwater Canyon":{ll:[34.127,-118.404],at:"the park",q:"TreePeople, Coldwater Canyon Park"},
 "Heritage Square Museum":{ll:[34.088,-118.204],at:"the museum",q:"Heritage Square Museum"},
 "Museum of Neon Art":{ll:[34.149,-118.256],at:"the museum",q:"Museum of Neon Art, Glendale"},
 "Flight Path Museum at LAX":{ll:[33.939,-118.387],at:"the museum",q:"Flight Path Museum LAX"},
 "Museum of Flying":{ll:[34.017,-118.444],at:"the museum",q:"Museum of Flying, Santa Monica"},
 "NHRA Motorsports Museum":{ll:[34.083,-117.766],at:"the museum",q:"NHRA Motorsports Museum, Pomona"},
 "Los Angeles Live Steamers":{ll:[34.152,-118.308],at:"the railroad",q:"Los Angeles Live Steamers Railroad Museum"},
 "Bob Baker Marionette Theater":{site:"https://www.bobbakermarionettes.com/",ll:[34.11,-118.19],at:"the theater",q:"Bob Baker Marionette Theater"},
 "Discovery Cube Los Angeles":{ll:[34.274,-118.414],at:"the museum",q:"Discovery Cube Los Angeles"},
 "Cabrillo Marine Aquarium":{ll:[33.71,-118.286],at:"the aquarium",q:"Cabrillo Marine Aquarium"},
 "Kidspace Children's Museum":{site:"https://kidspacemuseum.org/",ll:[34.158,-118.16],at:"the museum",q:"Kidspace Children's Museum"},
 "Mission San Fernando Rey de Espa\u00f1a":{ll:[34.273,-118.461],at:"the mission",q:"Mission San Fernando Rey de España"},
 "Nethercutt Museum & Collection":{ll:[34.304,-118.459],at:"the museum",q:"Nethercutt Museum"},
 "Watts Towers":{ll:[33.939,-118.241],at:"the towers",q:"Watts Towers Arts Center"},
 "Wende Museum of the Cold War":{site:"https://www.wendemuseum.org/",ll:[34.013,-118.387],at:"the museum",q:"Wende Museum"},
 "Museum of Jurassic Technology":{ll:[34.025,-118.395],at:"the museum",q:"Museum of Jurassic Technology"},
 "Museum of Tolerance":{ll:[34.053,-118.401],at:"the museum",q:"Museum of Tolerance"},
 "Getty Villa":{site:"https://www.getty.edu/visit/villa/",ll:[34.045,-118.565],at:"the museum",q:"Getty Villa"},
 "Warner Bros. Studio Tour Hollywood":{site:"https://www.wbstudiotour.com/",ll:[34.15,-118.337],at:"the studio",q:"Warner Bros. Studio Tour Hollywood"},
 "Universal Studios Student Backlot Tour":{ll:[34.138,-118.353],at:"the studio",q:"Universal Studios Hollywood"},
 "NASA Goldstone Deep Space Network":{ll:[35.427,-116.89],at:"the complex",q:"Goldstone Deep Space Communications Complex"},
 "USC Catalina hyperbaric chamber":{ll:[33.446,-118.485],at:"the marine lab near Two Harbors",q:"USC Wrigley Marine Science Center"},
 "Private night on Mount Wilson's 60-inch telescope":{site:"https://www.mtwilson.edu/",ll:[34.224,-118.057],at:"the observatory",q:"Mount Wilson Observatory"},
 "Port of LA harbor boat tours":{ll:[33.738,-118.279],at:"the harbor",q:"Port of Los Angeles, San Pedro"},
 "LA City Hall observation deck":{ll:[34.054,-118.243],at:"City Hall",q:"Los Angeles City Hall"},
 "NASA JPL tour":{site:"https://www.jpl.nasa.gov/events/tours/",ll:[34.201,-118.171],at:"JPL",q:"NASA Jet Propulsion Laboratory"},
 "Space Shuttle Endeavour":{site:"https://californiasciencecenter.org/",ll:[34.016,-118.286],at:"the science center",q:"California Science Center"},
 "Japanese Garden at the Tillman plant":{site:"https://www.thejapanesegarden.com/",ll:[34.183,-118.484],at:"the garden",q:"The Japanese Garden, Van Nuys"},
 "Rancho Cucamonga Quakes Scout campout":{ll:[34.1,-117.549],at:"the ballpark",q:"LoanMart Field, Rancho Cucamonga"},
 "Lake Elsinore Storm Scout campout":{ll:[33.656,-117.301],at:"the ballpark",q:"Lake Elsinore Diamond"},
 "Dodger Stadium tour":{site:"https://www.mlb.com/dodgers/ballpark/tours",ll:[34.0739,-118.24],at:"the stadium",q:"Dodger Stadium"},
 "Petersen Museum Vault":{site:"https://www.petersen.org/",ll:[34.0624,-118.3612],at:"the museum",q:"Petersen Automotive Museum"},
 "SoFi Stadium tour":{site:"https://www.sofistadium.com/",ll:[33.9535,-118.3392],at:"the stadium",q:"SoFi Stadium"},
 "Warner Bros. Studio Tour":{site:"https://www.wbstudiotour.com/",ll:[34.15,-118.337],at:"the studio",q:"Warner Bros. Studio Tour Hollywood"},
 "Aquarium of the Pacific sleepover":{site:"https://www.aquariumofpacific.org/",ll:[33.762,-118.197],at:"the aquarium",q:"Aquarium of the Pacific"},
 "Camp Battleship (USS Iowa)":{ll:[33.742,-118.277],at:"the ship",q:"Battleship USS Iowa Museum"},
 "Rose Bowl stadium tour":{site:"https://www.rosebowlstadium.com/",ll:[34.1613,-118.1676],at:"the stadium",q:"Rose Bowl Stadium"}
};
// Smaller box for the non-trip tabs: who to call, the card's own site, weather and directions.
function placeBox(p,link){
  const tel=p.phone?`<a class="num" href="tel:${p.phone.replace(/[^0-9]/g,"")}">${p.phone}</a>`:"";
  const who=p.who?`<p>${p.who}${tel?`: ${tel}`:""}</p>`:(p.site?"":`<p class="byg-none">Use the source link for hours, booking and group rates.</p>`);
  const wx=p.ll?`<p>Weather and directions for ${p.at}: <a href="https://forecast.weather.gov/MapClick.php?lat=${p.ll[0]}&lon=${p.ll[1]}" target="_blank" rel="noopener">7-day forecast ↗</a> · <a href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(p.q||p.ll.join(","))}" target="_blank" rel="noopener">Directions ↗</a></p>`:"";
  const site=p.site?`<p><a href="${p.site}" target="_blank" rel="noopener">Official site ↗</a></p>`:"";
  return `<div class="byg"><b>Before you go</b>${who}${site}${wx}</div>`;
}
// One "Before you go" box for any listing: agency + own phone, conditions and booking links, and status.
function contactFor(id,link){
  const c=CONTACT[id]||{}, a=AG[c.ag]||{};
  const ph=c.phone||(typeof PHONES!=="undefined"&&PHONES[id])||a.phone||"";
  return {who:c.who||a.name||"",phone:ph,cond:c.cond||a.cond||"",book:c.book||a.book||"",site:link||""};
}
function statusFor(i){
  const s=STATUS[i.id]||(i.status?{s:i.status,opens:i.opens||""}:null);
  return s;
}
function beforeYouGo(i){
  const c=contactFor(i.id,i.link), s=statusFor(i);
  const tel=c.phone?`<a class="num" href="tel:${c.phone.replace(/ ext.*$/,"").replace(/[^0-9]/g,"")}">${c.phone}</a>`:"";
  const st=s?`<p class="byg-status ${s.s}">${s.s==="closed"?"Closed":s.s==="seasonal"?"Seasonal":"Check status before planning"}${s.opens?` · expected to reopen ${s.opens}`:""}${s.why?`. ${s.why}`:""}${s.checked?` (last checked ${s.checked})`:""}</p>`:"";
  const k=COORDS[i.id], ll=k&&k.ll;
  const wx=ll?`<p>Weather and directions for ${k.at}: <a href="https://forecast.weather.gov/MapClick.php?lat=${ll[0]}&lon=${ll[1]}" target="_blank" rel="noopener">7-day forecast ↗</a> · <a href="https://www.google.com/maps/dir/?api=1&destination=${k.q?encodeURIComponent(k.q):ll[0]+","+ll[1]}" target="_blank" rel="noopener">Directions ↗</a>${["Hikes","Backpacking","Rocks & peaks"].includes(i.cat)&&!/hike-master/.test(location.pathname)?` · <a href="hike-master.html#trip=${i.id}">Plan the route in Hike Master</a>`:""}</p>`:"";
  const links=[c.cond&&`<a href="${c.cond}" target="_blank" rel="noopener">Current conditions ↗</a>`,c.book&&`<a href="${c.book}" target="_blank" rel="noopener">Book / permits ↗</a>`].filter(Boolean).join(" · ");
  return `<div class="byg"><b>Before you go</b>${st}${c.who?`<p>${c.who}${tel?`: ${tel}`:""}</p>`:tel?`<p>Call: ${tel}</p>`:`<p class="byg-none">No phone listed yet. Use the source link to contact them.</p>`}${links?`<p>${links}</p>`:""}${wx}</div>`;
}

// ---------- add the box to trip cards as the page draws them ----------
(() => {
  const css = `.byg{font-size:13px;border:1px solid var(--line,#ddd);border-radius:6px;padding:6px 9px;margin:8px 0}
.byg p{margin:3px 0}.byg b{display:block;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted,#666)}
.byg .num{font-family:var(--mono,monospace)}.byg-status{font-weight:600;color:var(--warn,#a33)}.byg-none{color:var(--muted,#666)}`;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  const rows = {}; (typeof T !== "undefined" ? T : []).forEach(r => rows[r[0]] = r);
  function enhance(card) {
    if (card.dataset.byg) return;
    const box = card.querySelector("input[data-done]");
    if (!box) {
      const h = card.querySelector("h3"), p = h && PLACES[h.textContent.trim()]; if (!p) return;
      card.dataset.byg = "1";
      const anchor2 = card.querySelector(".badges") || card.querySelector(".cardfoot");
      if (anchor2) anchor2.insertAdjacentHTML("beforebegin", placeBox(p)); else card.insertAdjacentHTML("beforeend", placeBox(p));
      return;
    }
    const r = rows[box.dataset.done]; if (!r) return;
    card.dataset.byg = "1";
    const i = { id: r[0], cat: r[2], link: r[11], ...(r[12] || {}) };
    // the old "Call:" line is replaced by the box (route cards keep their "Getting there" line)
    card.querySelectorAll("p.phone").forEach(p => { if (/^Call:/.test(p.textContent.trim())) p.remove(); });
    const s = statusFor(i), meta = card.querySelector(".meta");
    if (meta) {
      meta.querySelectorAll(".p-warn").forEach(p => p.remove());
      if (s) meta.insertAdjacentHTML("beforeend", `<span class="pill p-warn">${s.s === "closed" ? "Closed" + (s.opens ? " until " + s.opens : "") : s.s === "seasonal" ? "Seasonal" : "Check status"}</span>`);
    }
    const anchor = card.querySelector(".badges") || card.querySelector(".cardfoot");
    if (anchor) anchor.insertAdjacentHTML("beforebegin", beforeYouGo(i)); else card.insertAdjacentHTML("beforeend", beforeYouGo(i));
  }
  const run = () => document.querySelectorAll("article.card").forEach(enhance);
  new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
  run();
})();
