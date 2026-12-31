// Values for game update 8.0, level 85. Everything patch-specific is in this block.
const LEVEL = 85;
const PIECE = 918;        // tertiary stat on any 380 piece, implants included
const LEFT_SLOTS = 8;     // main hand, offhand, head, chest, gloves, legs, boots, earpiece
const AUG_SLOTS = 14;
const CRYSTALS = 2 * 41;
const COMPANION = 1;      // % accuracy and % crit multiplier from companion bonuses

const STIMS = {
    orange: { accuracy: 264, crit: 109 },
    purple: { accuracy: 264, crit: 109 },
    blue: { accuracy: 251, crit: 104 },
    green: { accuracy: 240, crit: 99 },
    versatile: { accuracy: 0, crit: 0, mastery: 264, power: 109 },
    none: { accuracy: 0, crit: 0 },
};

// Endurance and power on an augment (always equal), by its main stat
const AUGMENT_POWER = { 0: 0, 162: 212, 147: 193, 133: 175, 130: 171, 123: 163, 108: 144, 95: 126 };

// Character base + a full set of 380 gear
const BASE = {
    mastery: 1150 + 21948,
    endurance: 1035 + 28170,
    power: 15530,
    health: 309295,
};
const DATACRONS = { mastery: 224, endurance: 80 }; // all of them

// Rating to percent. All three stats cap at 30% and only differ in divisor.
const DIVISOR = { accuracy: 3.2, alacrity: 3.2, crit: 2.41 };
const DECAY = Math.log(1 - 1 / 30);

const toPercent = (rating, stat) =>
    30 * (1 - Math.exp((DECAY * rating) / (LEVEL * DIVISOR[stat])));

const toRating = (percent, stat) =>
    percent <= 0 ? 0 : Math.ceil((LEVEL * DIVISOR[stat] * Math.log(1 - percent / 30)) / DECAY - 1e-9);

const alacrityTarget = (gcd, passive) => toRating((1.5 / gcd - 1) * 100 - passive, "alacrity");

// Stats that don't depend on the split, plus crit chance, which needs mastery.
// Assumes all four class buffs (5% mastery, endurance and crit chance) and companion bonuses.
function characterSheet(critRating, augment, stim, datacrons) {
    const augmentPower = AUG_SLOTS * AUGMENT_POWER[augment];
    const bonus = datacrons ? DATACRONS : { mastery: 0, endurance: 0 };
    const mastery = (BASE.mastery + bonus.mastery + (stim.mastery || 0)) * 1.05;
    const endurance = (BASE.endurance + bonus.endurance + augmentPower) * 1.05;
    return {
        mastery,
        endurance,
        power: BASE.power + augmentPower + (stim.power || 0),
        health: (BASE.health + endurance * 14) * 1.01,
        critChance: 5 + 5 + COMPANION + toPercent(critRating, "crit")
            + 20 * (1 - Math.exp((Math.log(1 - 1 / 20) * mastery) / (LEVEL * 12.93))),
    };
}

// Every split that reaches both targets, highest crit first.
function findBuilds({ accuracy, alacrity, augment, implants, stim, crystals }) {
    const augSlots = augment ? AUG_SLOTS : 0;
    const augsFor = (missing) => (missing <= 0 ? 0 : Math.ceil(missing / augment));
    const implantAlac = implants.filter((s) => s === "alacrity").length;
    const implantCrit = implants.length - implantAlac;
    const builds = [];

    for (let accGear = 0; accGear <= LEFT_SLOTS; accGear++) {
        for (let alacGear = 0; alacGear + accGear <= LEFT_SLOTS; alacGear++) {
            const accBase = accGear * PIECE + stim.accuracy;
            const alacBase = (alacGear + implantAlac) * PIECE;
            const accAugs = augsFor(accuracy - accBase);
            const alacAugs = augsFor(alacrity - alacBase);
            const critAugs = augSlots - accAugs - alacAugs;
            if (critAugs < 0) continue;

            const critGear = LEFT_SLOTS - accGear - alacGear;
            builds.push({
                accuracy: { gear: accGear, implants: 0, augs: accAugs, rating: accBase + accAugs * augment },
                alacrity: { gear: alacGear, implants: implantAlac, augs: alacAugs, rating: alacBase + alacAugs * augment },
                crit: {
                    gear: critGear, implants: implantCrit, augs: critAugs,
                    rating: (critGear + implantCrit) * PIECE + critAugs * augment + stim.crit + (crystals ? CRYSTALS : 0),
                },
            });
        }
    }

    return builds.sort((a, b) =>
        b.crit.rating - a.crit.rating || b.crit.augs - a.crit.augs);
}

// Rework splits to use exactly this many crit augments, or as many as the targets
// allow. Any augment that isn't needed for a target goes into alacrity.
function withCritAugs(builds, count, augment) {
    const used = Math.min(count, Math.max(...builds.map((b) => b.crit.augs)));
    const extra = (b) => b.crit.augs - used;
    const move = (part, augs) => ({ ...part, augs: part.augs + augs, rating: part.rating + augs * augment });

    return builds
        .filter((b) => extra(b) >= 0)
        .sort((a, b) => (b.crit.rating - extra(b) * augment) - (a.crit.rating - extra(a) * augment) || extra(a) - extra(b))
        .map((b) => ({ ...b, alacrity: move(b.alacrity, extra(b)), crit: move(b.crit, -extra(b)) }));
}

if (typeof module !== "undefined") {
    module.exports = { toPercent, toRating, alacrityTarget, findBuilds, withCritAugs, characterSheet, STIMS };
} else {
    start();
}

function start() {
    const $ = (id) => document.getElementById(id);
    const form = $("settings");
    const STORE = "swtor-gear-8.0";
    const NAMES = { accuracy: "Accuracy", alacrity: "Alacrity", crit: "Critical" };
    const num = (n) => n.toLocaleString("en");
    const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

    const shownPercent = (stat, rating, passive) => ({
        accuracy: 100 + COMPANION,
        alacrity: passive,
        crit: 50 + COMPANION,
    })[stat] + toPercent(rating, stat);

    function restore() {
        try {
            const saved = JSON.parse(localStorage.getItem(STORE)) || {};
            for (const [id, value] of Object.entries(saved)) {
                const field = $(id);
                if (!field || field.form !== form) continue;
                if (field.type === "checkbox") field.checked = value;
                else if (field.tagName !== "SELECT" || [...field.options].some((o) => o.value === value)) field.value = value;
            }
        } catch { /* storage unavailable: use defaults */ }
    }

    function save() {
        const values = {};
        for (const f of form.elements) if (f.id) values[f.id] = f.type === "checkbox" ? f.checked : f.value;
        try { localStorage.setItem(STORE, JSON.stringify(values)); } catch { /* same */ }
    }

    const blocks = (build, part) => Object.keys(NAMES).map((stat) =>
        `<i class="${stat}">${NAMES[stat].slice(0, 2)}</i>`.repeat(build[stat][part])).join("");

    function render() {
        const passive = Number($("passive").value);
        const buffer = Math.max(0, Math.floor(Number($("buffer").value) || 0));
        const threshold = alacrityTarget(Number($("gcd").value), passive);
        const target = {
            accuracy: toRating(Number($("accuracy").value), "accuracy"),
            alacrity: threshold + buffer,
        };
        const augment = Number($("augment").value);
        const all = findBuilds({
            ...target,
            augment,
            implants: [$("implant1").value, $("implant2").value],
            stim: STIMS[$("stim").value],
            crystals: $("crystals").checked,
        });

        const entered = $("crit-aug-count").value.trim();
        const count = augment && entered !== "" ? Math.min(AUG_SLOTS, Math.max(0, Math.floor(Number(entered)))) : null;
        const builds = count === null ? all : withCritAugs(all, count, augment);
        $("crit-aug-count").disabled = !augment;

        $("found").hidden = !builds.length;
        $("empty").hidden = builds.length > 0;
        if (!builds.length) return;

        const best = builds[0];
        const cost = all[0].crit.rating - best.crit.rating;
        $("summary").textContent = count !== null && best.crit.augs < count
            ? `These targets only leave room for ${plural(best.crit.augs, "crit augment")}, so this uses as many as it can.`
            : cost ? `The most crit you can get with ${plural(count, "crit augment")}. Using ${all[0].crit.augs} would give ${num(cost)} more crit rating.`
            : "Hits both targets with the most crit left over.";
        const pct = (stat, rating) => `${shownPercent(stat, rating, passive).toFixed(2)}%`;
        const spare = (stat, build) => build[stat].rating - target[stat];

        $("best").innerHTML = Object.keys(NAMES).map((stat) => {
            const { gear, implants, augs, rating } = best[stat];
            const note = stat === "crit" ? "crit multiplier"
                : target[stat] ? `${num(target[stat])} needed, ${num(spare(stat, best))} spare`
                : "no target";
            return `<tr>
                <th scope="row"><span class="dot ${stat}"></span>${NAMES[stat]}</th>
                <td>${gear}</td><td>${implants}</td><td>${augs}</td>
                <td class="total"><b>${num(rating)}</b> <span>${pct(stat, rating)}</span><small>${note}</small></td>
            </tr>`;
        }).join("");

        const sheet = characterSheet(best.crit.rating, augment, STIMS[$("stim").value], $("datacrons").checked);
        const whole = (n) => num(Math.round(n));
        const rated = (rating, percent) => `${num(rating)} <span>${percent}</span>`;
        $("stats").innerHTML = [
            ["Mastery", whole(sheet.mastery)],
            ["Endurance", whole(sheet.endurance)],
            ["Power", whole(sheet.power)],
            ["Max health", whole(sheet.health)],
            ["Critical chance", rated(best.crit.rating, `${sheet.critChance.toFixed(2)}%`)],
            ["Critical multiplier", rated(best.crit.rating, pct("crit", best.crit.rating))],
            ["Accuracy", rated(best.accuracy.rating, pct("accuracy", best.accuracy.rating))],
            ["Alacrity", rated(best.alacrity.rating, pct("alacrity", best.alacrity.rating))],
        ].map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join("");

        $("gear-blocks").innerHTML = blocks(best, "gear");
        $("implant-blocks").innerHTML = blocks(best, "implants");
        $("augment-row").hidden = !augment;
        $("augment-blocks").innerHTML = blocks(best, "augs");

        const others = builds.slice(1, 8);
        $("others-section").hidden = !others.length;
        $("others").innerHTML = others.map((b) => {
            const split = (stat) =>
                `<td>${plural(b[stat].gear + b[stat].implants, "piece")}${augment ? `<small>${plural(b[stat].augs, "augment")}</small>` : ""}</td>`;
            const lost = best.crit.rating - b.crit.rating;
            return `<tr>${split("accuracy")}${split("alacrity")}${split("crit")}
                <td><b>${num(b.crit.rating)}</b><small>${lost ? `${num(lost)} less` : "same crit"}</small></td></tr>`;
        }).join("");
    }

    restore();
    render();
    document.addEventListener("input", () => { save(); render(); });
    form.addEventListener("submit", (e) => e.preventDefault());
    $("reset-all").addEventListener("click", () => { form.reset(); save(); render(); });

    for (const [button, id] of [["open-stats", "stats-dialog"], ["open-guide", "guide"]]) {
        const dialog = $(id);
        $(button).addEventListener("click", () => dialog.showModal());
        dialog.querySelector("[data-close]").addEventListener("click", () => dialog.close());
        dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });
    }
}

// if (typeof window !== "undefined") {
//     window.addEventListener("load", () => {
//         fetch("https://izrite.com/loggames?body=swtor_8.0_calc").catch(() => {});
//     });
// }
