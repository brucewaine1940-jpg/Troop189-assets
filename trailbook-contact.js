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
 tourfoothills:{ll:[34.0975,-117.6467],at:"start, 217 E A St, Upland"}
};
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
  const wx=ll?`<p>Weather and directions for ${k.at}: <a href="https://forecast.weather.gov/MapClick.php?lat=${ll[0]}&lon=${ll[1]}" target="_blank" rel="noopener">7-day forecast ↗</a> · <a href="https://www.google.com/maps/dir/?api=1&destination=${ll[0]},${ll[1]}" target="_blank" rel="noopener">Directions ↗</a></p>`:"";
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
    const box = card.querySelector("input[data-done]"); if (!box) return;
    const r = rows[box.dataset.done]; if (!r) return;
    card.dataset.byg = "1";
    const i = { id: r[0], link: r[11], ...(r[12] || {}) };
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
