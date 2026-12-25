// What type a Pokemon is in the games, for "water type". Server and saved copy only: other pages fetch it when a search asks (../load.ts).
import { normalizeText } from "@/lib/db/text";
import { speciesIn } from "@/lib/kids/species-in";

/** Two letters for each Pokemon, in Pokedex order (the letters are in ../types.ts). A dot: it has only one. */
export const TYPES = "gpgpgpf.f.fyw.w.w.b.b.bybpbpbpnynynyn.n.nynyp.p.e.e.u.u.p.p.pup.p.puq.q.f.f.nqnqpypygpgpgpbgbgbpbpu.u.n.n.w.w.k.k.f.f.w.w.wks.s.s.k.k.k.gpgpgpwpwprururuf.f.wswsememnynynyw.wip.p.w.wihphphprus.s.w.w.e.e.gsgsu.u.k.k.n.p.p.ururn.g.n.w.w.w.w.w.wssqbyise.f.b.n.w.wywin.n.w.e.f.n.rwrwrwrwryn.iyeyfyd.d.dys.s.g.g.g.f.f.f.w.w.w.n.n.nynybybybpbppywewee.q.nqq.qysysye.e.e.g.wqwqr.w.gygygyn.g.g.bywuwus.a.aywsh.s.s.nsb.bmn.uymuq.q.wpbmbrbkain.n.f.friuiuwrw.w.iywymyafafwdu.u.n.n.n.k.k.ise.f.n.n.e.f.w.rururasyfysgg.g.g.f.fkfkw.wuwua.a.n.n.b.b.byb.bpwgwgwgg.gaganynywywysqsqsqbwbyg.gkn.n.n.bubybhn.n.n.k.k.nqr.n.n.ahmqmrmrmrkskse.e.e.e.b.b.gpp.p.wawaw.w.fufuf.s.s.n.u.ududg.ganydyn.p.rsrswuwuw.waususrgrgrbrbw.w.n.n.h.h.h.h.gys.a.s.i.i.iwiwiww.w.w.wrw.d.d.dymsmsmsr.i.m.dsdsw.u.dymss.g.g.guf.fkfkw.w.wmnynynyn.nwb.b.e.e.e.gpgpr.r.rmrmb.bgbybybye.w.w.g.g.w.wun.hyhyn.n.h.ayn.n.s.papamsmsr.sqn.nyhadududun.k.kmu.u.pbpapkpkg.w.w.wygigiaiemn.urg.e.f.qybyg.i.uyiun.skrmh.ihehs.s.s.mdwdfmn.hds.w.w.a.g.n.sfg.g.g.f.fkfkw.w.w.n.n.n.n.n.a.a.g.g.f.f.w.w.s.s.nynynye.e.r.r.r.sysyu.umn.k.k.k.w.wuwuk.k.bgbgbgbpbpbpgqgqg.g.w.uauauaf.f.g.brbrakaksyh.h.wrwrryryp.p.a.a.n.n.s.s.s.s.s.s.wywyi.i.i.ngngeyb.bmgpgpwhwhw.bebegmgmm.m.m.e.e.e.s.s.hfhfhfd.d.d.i.i.i.b.b.uek.k.d.uhuhamamn.nynyayayf.bmadadadbfbfmkrkgky.eydfdeuydiwknsbmg.g.gkf.f.fsw.w.wan.nunyfyfyb.b.byfnfnq.q.q.g.g.k.kan.s.s.mhmhmhq.q.q.q.asasrwrwpwpdw.w.enenrdrdririq.kyeqrqd.d.d.mqhghghghgi.i.ydydq.aydurqshfwgygyghf.f.faw.w.wqnynynyn.n.b.bebek.kifybqbqr.r.w.pwpwu.u.wbwbg.g.gqgqpfpfnknkg.g.g.q.nsk.bwbwhuhuw.n.n.ryn.fdeqhqwsndhgd.dkdkeqsqgqwqs.s.smshrpbkbke.mygmads.mqkhp.pdrmfhe.m.m.g.g.g.f.f.f.w.w.w.n.n.y.y.ymb.bsbsa.a.g.g.n.n.w.wre.e.r.rfrfgdgdgdu.u.yww.w.epepfbfbk.k.h.h.s.s.sqaqaqaqanm.h.k.isuhq.q.k.e.ibibr.i.sneam.m.edeiwdwimddhdhdhq.k.pdk.kaage.d.i.h.sgnsbrunwhkpapqyg.g.gaf.f.fhw.w.wkn.n.b.b.b.bae.ekekn.n.q.q.gngngnnyr.r.r.f.fsfhe.e.eyeya.a.pnpnghghugugr.g.gfb.bss.s.qmqmqmw.w.yaw.w.mpmpdnm.rprph.h.yki.i.wsw.dwkhpunsn.amukqsgahqbkeuumiwkeayfpredididih.mhagaiauafdaqkkdedwdgsgdghghpkpspqg.mdgdfdedrsmsn.ph";
/** Forms of another region that have other types: [letters, number and types]. */
const FORMS: Record<string, string> = {
  alolan: "19an 20an 26es 27im 28im 37i 38iq 50um 51um 52a 53a 74re 75re 76re 88pa 89pa 103gd 105fh",
  galarian: "52m 77s 78sq 79s 80ps 83k 110pq 122is 144sy 145ky 146ay 199ps 222h 263an 264an 554i 555i 562uh 618um",
  hisuian: "58fr 59fr 100eg 101eg 157fh 211ap 215kp 503wa 549gk 570nh 571nh 628sy 705md 706md 713ir 724gk",
  paldean: "128k 194pu",
};
const forms = new Map(Object.entries(FORMS).flatMap(([region, list]) => list.split(" ").map((x): [string, string] => [`${region} ${Number.parseInt(x, 10)}`, x.replace(/^\d+/, "")])));

/** The letters of the types of the Pokemon in a card's name, "" for none. */
export function typesOf(name: string): string {
  const id = speciesIn(name);
  if (!id) return "";
  const region = /\b(alolan|galarian|hisuian|paldean)\b/.exec(normalizeText(name))?.[1];
  return (region && forms.get(`${region} ${id}`)) || TYPES.slice(id * 2 - 2, id * 2).replace(".", "");
}
