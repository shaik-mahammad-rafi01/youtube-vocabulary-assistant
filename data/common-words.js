// Common everyday English words that should NOT be flagged as difficult.
// Attached to globalThis so both content scripts and service worker (if imported) can use it.
(function (root) {
  const COMMON_WORDS_RAW = `
a able about above across act actually add after again against age ago agree air all almost alone along already also although always am among an and another any anyone anything anywhere appear are area around arrive art as ask at attack attention available away
back bad bag ball bank bar base be bear beat beautiful became because become bed been before began begin behind believe belong below beneath beside best better between beyond big bill bit black blood blue board boat body book born both bottom box boy break bring brother brought build built burn bus business busy but buy by
call came can cannot capital car card care carry case cat catch cause center century certain chair chance change check child children choice choose church circle city class clean clear close cloth clothes cloud club coat cold collect college color come common company compare complete computer concern condition consider contain continue control cook cool copy corner cost could count country course cover create cross crowd cry cup cut
dad dance danger dark data date daughter day dead deal dear death decide deep degree depend describe design desk detail determine develop die difference different difficult dinner direct direction discover discuss disease do doctor does dog dollar done door double doubt down draw dream dress drink drive drop dry due during dust duty
each ear early earth east easy eat edge education effect effort eight either else empty end enemy energy enjoy enough enter entire environment equal especially even evening event ever every everybody everyone everything everywhere exact example except excite exercise exist expect experience explain express eye
face fact fail fair fall family famous far farm fast fat father fear feature feed feel feet fell felt few field fight figure fill film final finally find fine finger finish fire first fish fit five fix flat floor flow flower fly follow food foot for force foreign forest forget form former forward four free fresh friend from front fruit full fun function funny future
gain game garden gas gather gave general generation get girl give glad glass go god goes gold gone good got government grand grass great green grew ground group grow guess guest guide gun
had hair half hall hand handle hang happen happy hard hardly has hat hate have he head health hear heard heart heat heavy held hell hello help her here hers herself high hill him himself his history hit hold hole home hope horse hospital hot hotel hour house how however huge human hundred hung hungry hunt hurry hurt husband
i ice idea identify if ill imagine immediate important improve in include indeed independent indicate individual industry information inside instead interest international into introduce invent invite iron is island it its itself
job join joke journey joy judge jump just
keep kept key kick kid kill kind king kitchen knee knew knife knock know knowledge
lack lady laid lake land language large last late later laugh law lay lead leader learn least leave led left leg length less let letter level library lie life lift light like likely limit line lip list listen little live local lock long look lord lose loss lost lot loud love low lower luck lunch
machine mad made magic main mainly major make male man manage manner many map march mark market marry mass master match material matter may maybe me meal mean meaning meant measure media medical meet meeting member memory mention menu mere message metal method middle might mile military milk million mind mine minister minor minute mirror miss mistake mix model modern moment money month moon more morning most mother motion mountain mouse mouth move movement movie much mud multiple murder music must my myself
name narrow nation native natural nature near nearly necessary neck need negative neighbor neither nerve net never new news next nice night nine no nobody noise none nor normal north nose not note nothing notice noun now number numerous nurse
object observe obtain obvious occasion occur ocean of off offer office officer official often oh oil ok okay old on once one only onto open operate opinion opportunity opposite or order ordinary organization organize original other otherwise ought our ours ourselves out outcome outside over own owner
pace pack page paid pain paint pair pale pan panel paper parent park part particular partly party pass passage past path patient pattern pay peace people per percent perfect perform perhaps period person personal phone photo pick picture piece pig pilot pink pipe pitch place plain plan plane planet plant plastic plate play player please pleasure plenty plus pocket poem poet point police policy polish polite political politics poor pop popular population port position positive possess possible post pot potato potential pound pour power practical practice praise pray prepare present president press pressure pretty prevent price pride primary prince principal principle print prior prison private prize probably problem proceed process produce product profession professor profile profit program progress project promise promote proof proper property propose protect proud prove provide public pull pump punish pupil pure purpose push put
quality quarter queen question quick quietly quiet quite quote
race radio rail rain raise ran range rapid rarely rate rather reach react read ready real realize really reason receive recent recognize recommend record recover red reduce refer reflect refuse regard region regular relate relation relative relax release remain remember remind remove rent repair repeat replace reply report represent request require research reserve resist resolve resource respect respond response rest restaurant result retain retire return reveal review reward rice rich rid ride right ring rise risk river road rock role roll roof room root rope rose rough round route row royal rub rubber rule run rural rush
sad safe safety said sail sake salad salary sale salt same sample sand sat satisfy save saw say scale scene schedule scheme school science scientist score screen sea search season seat second secret section sector secure see seed seek seem seen select self sell send senior sense sent sentence separate sequence series serious serve service session set settle seven several severe sex shade shadow shake shall shame shape share sharp she sheet shelf shell shelter shift shine ship shirt shock shoe shoot shop shore short shot should shoulder shout show shower shut sick side sight sign signal significant silence silent silly silver similar simple simply since sing single sink sir sister sit site situation six size skill skin sky slave sleep slice slide slight slightly slip slow slowly small smart smell smile smoke smooth snap snow so soap social society sock soft software soil solar soldier solid solution solve some somebody somehow someone something sometimes somewhat somewhere son song soon sorry sort soul sound soup source south southern space spare speak special species specific speech speed spend spent spill spin spirit spite split spoke spoken sport spot spread spring square stable staff stage stair stake stamp stand standard star stare start state statement station status stay steady steal steam steel steep step stick still stock stomach stone stood stop store storm story straight strange stranger strategy stream street strength stress stretch strict strike string strip strong strongly structure struggle stuck student study stuff stupid style subject submit subsequent substance substantial succeed success successful such such sudden suddenly suffer sufficient sugar suggest suit suitable sum summer sun super supply support suppose sure surely surface surgery surprise surround survey survive suspect sustain swallow swear sweat sweep sweet swim swing switch symbol sympathy system
table tail take tale talk tall tank tap tape target task taste tax tea teach teacher team tear technical technique technology teen telephone television tell temperature temporary tend tendency tennis tension tent term terrible territory test text than thank that the their theirs them themselves then theory there therefore these they thick thin thing think third this those though thought thousand threat threaten three threw throat through throughout throw thumb thus ticket tide tie tight till time tiny tip tire tired title to today toe together told tomorrow ton tone tongue tonight too took tool tooth top topic total touch tough tour toward towards tower town toy track trade tradition traditional traffic train training transfer transform transition translate transport trap travel treat treatment tree tremendous trend trial trick tried trip trouble truck true truly trust truth try tube tune tunnel turn twelve twenty twice twin two type typical
ugly ultimate unable uncle under undergo understand undertake uniform union unique unit unite universal universe university unknown unless unlike unlikely until unusual up upon upper upset urban urge us use used useful user usual usually
vacation valid valley valuable value variety various vary vast vegetable vehicle version very vessel veteran via victim victory video view village violate violent virtual virus visible visit visitor visual voice volume volunteer vote
wage wait wake walk wall want war warm warn wash waste watch water wave way we weak wealth weapon wear weather web wedding week weekend weigh weight welcome well went were west western wet what whatever wheel when whenever where whereas wherever whether which while whisper white who whoever whole whom whose why wide widely width wife wild will willing win wind window wine wing winner winter wire wise wish with within without witness woman women won wonder wonderful wood wooden wool word wore work worker world worm worried worry worse worst worth would wound wrap write writer writing written wrong wrote
yard yeah year yellow yes yesterday yet you young your yours yourself youth
zero zone
`;

  const COMMON_SET = new Set(
    COMMON_WORDS_RAW.trim()
      .split(/\s+/)
      .map((w) => w.toLowerCase().trim())
      .filter(Boolean)
  );

  // Also ignore common contractions or inflected endings when base is basic
  function isDifficultWord(rawWord) {
    if (!rawWord || typeof rawWord !== "string") return false;
    const clean = rawWord.toLowerCase().replace(/[^a-z]/g, "");
    if (clean.length < 5) return false; // short words (<=4 chars) are rarely "difficult" in video captions
    if (COMMON_SET.has(clean)) return false;

    // Check simple inflections (s, es, ed, ing, ly) against common set
    const suffixes = ["s", "es", "ed", "d", "ing", "ly", "er", "est"];
    for (const suf of suffixes) {
      if (clean.endsWith(suf) && clean.length - suf.length >= 3) {
        const stem = clean.slice(0, -suf.length);
        if (COMMON_SET.has(stem) || COMMON_SET.has(stem + "e")) {
          return false;
        }
      }
    }
    return true;
  }

  root.VIDVOCAB_WORDS = {
    COMMON_SET,
    isDifficultWord,
  };
})(typeof self !== "undefined" ? self : window);
