import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const TENANT = 'default-tenant';

interface MethodDef { code: string; name: string; category: string; description: string; }
interface FormulaDef { dim: string; name: string; formula: string; cat: string; desc: string; order: number; }

const METHODS: MethodDef[] = [
  // ── CARCASS ──
  { code:'Frameless_BetweenSides', name:'Frameless – Top/Bottom Between Sides', category:'CARCASS', description:'Sides are full height; top and bottom fit between the two sides. Most common frameless method.' },
  { code:'Frameless_OverSides', name:'Frameless – Top/Bottom Over Sides', category:'CARCASS', description:'Top and bottom panels run the full width; sides are shorter by 2×T.' },
  { code:'Frameless_SidesOnBottom', name:'Frameless – Sides On Bottom', category:'CARCASS', description:'Bottom is full width; sides sit on top of the bottom panel.' },
  { code:'Frameless_DadoTopBottom', name:'Frameless – Dado Top/Bottom Into Sides', category:'CARCASS', description:'Top and bottom are housed into dado grooves cut into the sides.' },
  { code:'Frameless_Suspended', name:'Frameless – Suspended (Wall Hung)', category:'CARCASS', description:'No toe kick or plinth. Cabinet hangs on wall via cleat or brackets.' },
  { code:'Frameless_OnLegs', name:'Frameless – On Adjustable Legs', category:'CARCASS', description:'Carcass sits on adjustable legs instead of a fixed toe kick.' },
  { code:'Frameless_OnSeparatePlinth', name:'Frameless – On Separate Plinth', category:'CARCASS', description:'Carcass body sits on a separate plinth box.' },
  { code:'Frameless_OpenTop', name:'Frameless – Open Top', category:'CARCASS', description:'No top panel. Used for tall units or appliance zones.' },
  { code:'Frameless_OpenBottom', name:'Frameless – Open Bottom', category:'CARCASS', description:'No bottom panel. Sides extend to floor.' },
  { code:'FaceFrame_Overlay', name:'Face Frame – Overlay', category:'CARCASS', description:'Frameless box with applied face frame. Doors overlay the frame.' },
  { code:'FaceFrame_Inset', name:'Face Frame – Inset', category:'CARCASS', description:'Frameless box with face frame. Doors/drawers sit flush inside frame openings.' },
  // ── BACK ──
  { code:'Back_AppliedFull', name:'Applied Full Back', category:'BACK', description:'Back panel nailed/screwed to the outside rear of the carcass.' },
  { code:'Back_Captured', name:'Captured Back', category:'BACK', description:'Back panel sits inside the carcass between all four edges.' },
  { code:'Back_Grooved', name:'Grooved Back', category:'BACK', description:'Back panel sits in grooves routed into sides, top and bottom.' },
  { code:'Back_Double', name:'Double Back (Service Void)', category:'BACK', description:'Two back panels with a service void gap between them for cables/pipes.' },
  { code:'Back_PartialLower', name:'Partial Back – Lower Only', category:'BACK', description:'Back covers only the lower portion. Used for sink cabinets.' },
  { code:'Back_PartialUpper', name:'Partial Back – Upper Only', category:'BACK', description:'Back covers only the upper portion.' },
  { code:'Back_Split', name:'Split Back', category:'BACK', description:'Two separate back panels (top and bottom) with a gap or rail between.' },
  { code:'Back_Removable', name:'Removable Back', category:'BACK', description:'Same size as captured/applied but uses clips for easy removal (service access).' },
  { code:'Back_None', name:'No Back', category:'BACK', description:'No back panel. Used for sink units, appliance zones, pass-through.' },
  // ── SHELF ──
  { code:'Shelf_Adjustable', name:'Adjustable Shelf', category:'SHELF', description:'Rests on shelf pins. Slightly narrower than opening for easy removal.' },
  { code:'Shelf_Fixed', name:'Fixed Shelf', category:'SHELF', description:'Permanently attached. Matches full opening width.' },
  { code:'Shelf_Housed', name:'Housed (Dado) Shelf', category:'SHELF', description:'Shelf sits in dado grooves cut into the sides. Very strong.' },
  { code:'Shelf_Glass', name:'Glass Shelf', category:'SHELF', description:'Glass panel on shelf pins with extra clearance for safety.' },
  { code:'Shelf_Pullout', name:'Pullout Shelf / Rollout Tray', category:'SHELF', description:'Mounted on slides. Width deducted for slide hardware.' },
  // ── PARTITION ──
  { code:'Partition_FullHeight', name:'Full-Height Partition', category:'PARTITION', description:'Vertical divider running full internal height.' },
  { code:'Partition_PartialUpper', name:'Partial Upper Partition', category:'PARTITION', description:'Partition covers only the upper zone.' },
  { code:'Partition_PartialLower', name:'Partial Lower Partition', category:'PARTITION', description:'Partition covers only the lower zone.' },
  { code:'Partition_DrawerSupport', name:'Drawer Support Partition', category:'PARTITION', description:'Short partition used to mount drawer slides in a center bay.' },
  // ── FRONT ──
  { code:'Front_OverlaySingleDoor', name:'Overlay Single Door', category:'FRONT', description:'One door overlaps the opening on all sides by amount O.' },
  { code:'Front_OverlayPairDoors', name:'Overlay Pair Doors', category:'FRONT', description:'Two doors share the opening with a center gap CG.' },
  { code:'Front_InsetSingleDoor', name:'Inset Single Door', category:'FRONT', description:'One door sits inside the opening with reveal gap K on each side.' },
  { code:'Front_InsetPairDoors', name:'Inset Pair Doors', category:'FRONT', description:'Two doors sit inside the opening with reveal K and center gap CG.' },
  { code:'Front_OverlayDrawer', name:'Overlay Drawer Front', category:'FRONT', description:'Drawer front overlaps the opening by O on each side.' },
  { code:'Front_InsetDrawer', name:'Inset Drawer Front', category:'FRONT', description:'Drawer front sits inside the opening with reveal K.' },
  { code:'Front_StackedDrawers', name:'Stacked Drawer Fronts (Equal)', category:'FRONT', description:'N equal drawer fronts stacked vertically with gap FG between each.' },
  { code:'Front_FalseDrawer', name:'False Drawer Front', category:'FRONT', description:'Decorative front with no drawer box behind it (e.g. sink front).' },
  { code:'Front_SlidingDoors', name:'Sliding Doors', category:'FRONT', description:'Doors slide on tracks. Each door width includes overlap.' },
  { code:'Front_LiftUpDoor', name:'Lift-Up / Flap Door', category:'FRONT', description:'Door hinges at top and lifts up. Size follows overlay/inset rules.' },
  // ── DRAWER BOX ──
  { code:'DrawerBox_FBBetweenSides', name:'Drawer Box – Front/Back Between Sides', category:'DRAWER_BOX', description:'Drawer front and back pieces fit between the side pieces.' },
  { code:'DrawerBox_SidesBetweenFB', name:'Drawer Box – Sides Between Front/Back', category:'DRAWER_BOX', description:'Side pieces fit between front and back pieces.' },
  // ── DRAWER BOTTOM ──
  { code:'DrawerBottom_Flush', name:'Drawer Bottom – Flush', category:'DRAWER_BOTTOM', description:'Bottom panel matches exact box width and depth. Nailed/screwed under.' },
  { code:'DrawerBottom_Dado', name:'Drawer Bottom – Dado (Grooved)', category:'DRAWER_BOTTOM', description:'Bottom sits in grooves on all four box sides. Most common method.' },
  { code:'DrawerBottom_AppliedUnder', name:'Drawer Bottom – Applied Under', category:'DRAWER_BOTTOM', description:'Bottom screwed to underside of box. Same outer dimensions as box.' },
];

// Formula definitions per method code
const FORMULAS: Record<string, FormulaDef[]> = {
  'Frameless_BetweenSides': [
    { dim:'HEIGHT', name:'Side Height', formula:'H', cat:'PANEL', desc:'H = Overall cabinet height. Side runs full height.', order:1 },
    { dim:'DEPTH', name:'Side Depth', formula:'D', cat:'PANEL', desc:'D = Overall cabinet depth.', order:2 },
    { dim:'WIDTH', name:'Top/Bottom Width', formula:'W - 2 * T', cat:'PANEL', desc:'W = Cabinet width, T = Panel thickness. Top/bottom fit between two sides.', order:3 },
    { dim:'DEPTH', name:'Top/Bottom Depth', formula:'D', cat:'PANEL', desc:'D = Overall cabinet depth.', order:4 },
    { dim:'WIDTH', name:'Internal Width (IW)', formula:'W - 2 * T', cat:'', desc:'IW = Internal width. W minus both side panel thicknesses.', order:5 },
    { dim:'HEIGHT', name:'Internal Height (IH)', formula:'H - 2 * T', cat:'', desc:'IH = Internal height. H minus top and bottom panel thicknesses.', order:6 },
  ],
  'Frameless_OverSides': [
    { dim:'HEIGHT', name:'Side Height', formula:'H - 2 * T', cat:'PANEL', desc:'H = Cabinet height, T = Panel thickness. Sides are shorter because top/bottom sit over them.', order:1 },
    { dim:'DEPTH', name:'Side Depth', formula:'D', cat:'PANEL', desc:'D = Overall cabinet depth.', order:2 },
    { dim:'WIDTH', name:'Top/Bottom Width', formula:'W', cat:'PANEL', desc:'W = Cabinet width. Top/bottom run full width in this method.', order:3 },
    { dim:'DEPTH', name:'Top/Bottom Depth', formula:'D', cat:'PANEL', desc:'D = Overall cabinet depth.', order:4 },
    { dim:'WIDTH', name:'Internal Width (IW)', formula:'W - 2 * T', cat:'', desc:'W minus both side thicknesses (sides are still inside).', order:5 },
    { dim:'HEIGHT', name:'Internal Height (IH)', formula:'H - 2 * T', cat:'', desc:'H minus top and bottom thicknesses.', order:6 },
  ],
  'Frameless_SidesOnBottom': [
    { dim:'WIDTH', name:'Bottom Width', formula:'W', cat:'PANEL', desc:'W = Cabinet width. Bottom runs full width; sides sit on top of it.', order:1 },
    { dim:'HEIGHT', name:'Side Height', formula:'H - T', cat:'PANEL', desc:'H = Cabinet height, T = Bottom thickness. Side is shorter by one panel.', order:2 },
    { dim:'WIDTH', name:'Top Width', formula:'W - 2 * T', cat:'PANEL', desc:'Top fits between the two sides.', order:3 },
  ],
  'Frameless_DadoTopBottom': [
    { dim:'HEIGHT', name:'Side Height', formula:'H', cat:'PANEL', desc:'H = Full cabinet height. Sides are full height with dado grooves.', order:1 },
    { dim:'WIDTH', name:'Top/Bottom Width (Dado)', formula:'W - 2 * T + 2 * GD', cat:'PANEL', desc:'W = Width, T = Side thickness, GD = Dado groove depth. Panel extends into grooves on each side.', order:2 },
  ],
  'Frameless_Suspended': [
    { dim:'HEIGHT', name:'Hanging Cleat Height', formula:'H * 0.15', cat:'RAIL', desc:'Cleat is typically 15% of cabinet height. Adjust as needed.', order:1 },
    { dim:'WIDTH', name:'Hanging Cleat Width', formula:'W - 2 * T', cat:'RAIL', desc:'Cleat fits between the two sides.', order:2 },
  ],
  'Frameless_OnSeparatePlinth': [
    { dim:'WIDTH', name:'Plinth Front Width', formula:'W', cat:'KICK', desc:'W = Cabinet width. Plinth front runs full width.', order:1 },
    { dim:'HEIGHT', name:'Plinth Front Height', formula:'TKH', cat:'KICK', desc:'TKH = Toe kick height. Standard is usually 100–150mm.', order:2 },
    { dim:'DEPTH', name:'Plinth Side Depth', formula:'D', cat:'KICK', desc:'D = Cabinet depth. Plinth sides run full depth.', order:3 },
    { dim:'HEIGHT', name:'Plinth Side Height', formula:'TKH', cat:'KICK', desc:'TKH = Toe kick height.', order:4 },
  ],
  'FaceFrame_Overlay': [
    { dim:'HEIGHT', name:'Stile Height (Left/Right)', formula:'H', cat:'RAIL', desc:'H = Cabinet height. Face frame stiles run full height.', order:1 },
    { dim:'WIDTH', name:'Top/Bottom Rail Width', formula:'W - 2 * FT', cat:'RAIL', desc:'W = Cabinet width, FT = Face frame stile width. Rail fits between stiles.', order:2 },
  ],
  // ── BACK METHODS ──
  'Back_AppliedFull': [
    { dim:'WIDTH', name:'Back Width', formula:'W', cat:'BACK', desc:'W = Cabinet width. Applied back covers the full exterior rear.', order:1 },
    { dim:'HEIGHT', name:'Back Height', formula:'H', cat:'BACK', desc:'H = Cabinet height. Full coverage.', order:2 },
  ],
  'Back_Captured': [
    { dim:'WIDTH', name:'Back Width', formula:'W - 2 * T', cat:'BACK', desc:'W = Width, T = Side thickness. Back fits inside the carcass.', order:1 },
    { dim:'HEIGHT', name:'Back Height', formula:'H - 2 * T', cat:'BACK', desc:'H = Height, T = Panel thickness. Fits between top and bottom.', order:2 },
  ],
  'Back_Grooved': [
    { dim:'WIDTH', name:'Back Width', formula:'W - 2 * T + 2 * GB', cat:'BACK', desc:'W = Width, T = Side thickness, GB = Groove depth. Panel extends into grooves.', order:1 },
    { dim:'HEIGHT', name:'Back Height', formula:'H - 2 * T + 2 * GB', cat:'BACK', desc:'H = Height, T = Panel thickness, GB = Groove depth.', order:2 },
  ],
  'Back_Double': [
    { dim:'WIDTH', name:'Outer Back Width', formula:'W', cat:'BACK', desc:'Outer back is applied full. W = Cabinet width.', order:1 },
    { dim:'HEIGHT', name:'Outer Back Height', formula:'H', cat:'BACK', desc:'H = Cabinet height.', order:2 },
    { dim:'WIDTH', name:'Inner Back Width', formula:'W - 2 * T', cat:'BACK', desc:'Inner back fits inside like a captured back.', order:3 },
    { dim:'HEIGHT', name:'Inner Back Height', formula:'H - 2 * T', cat:'BACK', desc:'Fits between top and bottom panels.', order:4 },
    { dim:'DEPTH', name:'Effective Internal Depth', formula:'D - SV - BT', cat:'', desc:'D = Depth, SV = Service void gap, BT = Back thickness. Usable depth after double back.', order:5 },
  ],
  'Back_PartialLower': [
    { dim:'WIDTH', name:'Partial Back Width', formula:'W - 2 * T', cat:'BACK', desc:'W = Width, T = Side thickness. Captured style.', order:1 },
    { dim:'HEIGHT', name:'Partial Back Height', formula:'OH', cat:'BACK', desc:'OH = Opening height of the lower zone only.', order:2 },
  ],
  // ── SHELF METHODS ──
  'Shelf_Adjustable': [
    { dim:'WIDTH', name:'Shelf Width', formula:'OW - 2 * K', cat:'SHELF', desc:'OW = Opening width, K = Clearance gap per side. Shelf is slightly narrower for easy removal.', order:1 },
    { dim:'DEPTH', name:'Shelf Depth', formula:'D - BT - SB', cat:'SHELF', desc:'D = Cabinet depth, BT = Back thickness, SB = Shelf setback from front edge.', order:2 },
  ],
  'Shelf_Fixed': [
    { dim:'WIDTH', name:'Shelf Width', formula:'OW', cat:'SHELF', desc:'OW = Opening width. Fixed shelf fills the full opening.', order:1 },
    { dim:'DEPTH', name:'Shelf Depth', formula:'D - BT', cat:'SHELF', desc:'D = Cabinet depth, BT = Back thickness.', order:2 },
  ],
  'Shelf_Housed': [
    { dim:'WIDTH', name:'Shelf Width (Dado)', formula:'OW + 2 * GD', cat:'SHELF', desc:'OW = Opening width, GD = Dado groove depth. Shelf extends into grooves on each side.', order:1 },
    { dim:'DEPTH', name:'Shelf Depth', formula:'D - BT', cat:'SHELF', desc:'D = Depth, BT = Back thickness.', order:2 },
  ],
  'Shelf_Glass': [
    { dim:'WIDTH', name:'Glass Shelf Width', formula:'OW - 6', cat:'SHELF', desc:'OW = Opening width. 3mm clearance each side for safety.', order:1 },
    { dim:'DEPTH', name:'Glass Shelf Depth', formula:'D - BT - SB', cat:'SHELF', desc:'D = Depth, BT = Back thickness, SB = Setback.', order:2 },
  ],
  'Shelf_Pullout': [
    { dim:'WIDTH', name:'Tray Width', formula:'OW - SD', cat:'SHELF', desc:'OW = Opening width, SD = Slide deduction (total for both sides).', order:1 },
    { dim:'DEPTH', name:'Tray Depth', formula:'D - BT - FC - RC', cat:'SHELF', desc:'D = Depth, BT = Back thickness, FC = Front clearance, RC = Rear clearance.', order:2 },
  ],
  // ── PARTITION METHODS ──
  'Partition_FullHeight': [
    { dim:'HEIGHT', name:'Partition Height', formula:'H - 2 * T', cat:'PANEL', desc:'H = Cabinet height, T = Panel thickness. Partition spans full internal height (IH).', order:1 },
    { dim:'DEPTH', name:'Partition Depth', formula:'D - BT', cat:'PANEL', desc:'D = Cabinet depth, BT = Back thickness. Full internal depth.', order:2 },
    { dim:'WIDTH', name:'Bay Width (Equal Bays)', formula:'(W - 2 * T - N * PT) / (N + 1)', cat:'', desc:'W = Width, T = Side thickness, N = Number of partitions, PT = Partition thickness. Calculates each equal bay.', order:3 },
  ],
  'Partition_DrawerSupport': [
    { dim:'HEIGHT', name:'Partition Height', formula:'OH', cat:'PANEL', desc:'OH = Drawer zone opening height. Partition only covers the drawer zone.', order:1 },
    { dim:'DEPTH', name:'Partition Depth', formula:'D - BT', cat:'PANEL', desc:'D = Depth, BT = Back thickness.', order:2 },
  ],
  // ── FRONT METHODS ──
  'Front_OverlaySingleDoor': [
    { dim:'WIDTH', name:'Door Width', formula:'OW + 2 * O', cat:'DOOR', desc:'OW = Opening width, O = Overlay amount per side.', order:1 },
    { dim:'HEIGHT', name:'Door Height', formula:'OH + 2 * O', cat:'DOOR', desc:'OH = Opening height, O = Overlay amount top and bottom.', order:2 },
  ],
  'Front_OverlayPairDoors': [
    { dim:'WIDTH', name:'Each Door Width', formula:'(OW + 2 * O - CG) / 2', cat:'DOOR', desc:'OW = Opening width, O = Overlay, CG = Center gap between the two doors. Total overlay shared between two doors.', order:1 },
    { dim:'HEIGHT', name:'Door Height', formula:'OH + 2 * O', cat:'DOOR', desc:'OH = Opening height, O = Overlay.', order:2 },
  ],
  'Front_InsetSingleDoor': [
    { dim:'WIDTH', name:'Door Width', formula:'OW - 2 * K', cat:'DOOR', desc:'OW = Opening width, K = Reveal/gap per side.', order:1 },
    { dim:'HEIGHT', name:'Door Height', formula:'OH - 2 * K', cat:'DOOR', desc:'OH = Opening height, K = Reveal gap.', order:2 },
  ],
  'Front_InsetPairDoors': [
    { dim:'WIDTH', name:'Each Door Width', formula:'(OW - CG - 2 * K) / 2', cat:'DOOR', desc:'OW = Opening width, CG = Center gap, K = Reveal per side.', order:1 },
    { dim:'HEIGHT', name:'Door Height', formula:'OH - 2 * K', cat:'DOOR', desc:'OH = Opening height, K = Reveal gap.', order:2 },
  ],
  'Front_OverlayDrawer': [
    { dim:'WIDTH', name:'Drawer Front Width', formula:'OW + 2 * O', cat:'DRAWER_FRONT', desc:'OW = Opening width, O = Overlay per side.', order:1 },
    { dim:'HEIGHT', name:'Drawer Front Height', formula:'OH + 2 * O', cat:'DRAWER_FRONT', desc:'OH = Opening height, O = Overlay.', order:2 },
  ],
  'Front_InsetDrawer': [
    { dim:'WIDTH', name:'Drawer Front Width', formula:'OW - 2 * K', cat:'DRAWER_FRONT', desc:'OW = Opening width, K = Reveal per side.', order:1 },
    { dim:'HEIGHT', name:'Drawer Front Height', formula:'OH - 2 * K', cat:'DRAWER_FRONT', desc:'OH = Opening height, K = Reveal.', order:2 },
  ],
  'Front_StackedDrawers': [
    { dim:'HEIGHT', name:'Each Front Height', formula:'(OH - (N - 1) * FG) / N', cat:'DRAWER_FRONT', desc:'OH = Total zone height, N = Number of drawers, FG = Front gap between drawers.', order:1 },
    { dim:'WIDTH', name:'Front Width (Overlay)', formula:'OW + 2 * O', cat:'DRAWER_FRONT', desc:'OW = Opening width, O = Overlay per side.', order:2 },
  ],
  'Front_FalseDrawer': [
    { dim:'WIDTH', name:'False Front Width', formula:'OW + 2 * O', cat:'DRAWER_FRONT', desc:'OW = Opening width, O = Overlay. Same sizing as real drawer front.', order:1 },
    { dim:'HEIGHT', name:'False Front Height', formula:'OH + 2 * O', cat:'DRAWER_FRONT', desc:'OH = Opening height, O = Overlay. No drawer box behind this front.', order:2 },
    { dim:'QTY', name:'Quantity', formula:'1', cat:'DRAWER_FRONT', desc:'Always 1. Decorative only, no drawer box generated.', order:3 },
  ],
  'Front_SlidingDoors': [
    { dim:'WIDTH', name:'Each Sliding Door Width', formula:'(OW + O) / 2', cat:'DOOR', desc:'OW = Opening width, O = Overlap between doors on the track.', order:1 },
    { dim:'HEIGHT', name:'Sliding Door Height', formula:'OH', cat:'DOOR', desc:'OH = Opening height. Adjust for track top/bottom clearance.', order:2 },
  ],
  'Front_LiftUpDoor': [
    { dim:'WIDTH', name:'Flap Door Width', formula:'OW + 2 * O', cat:'DOOR', desc:'OW = Opening width, O = Overlay. Same as standard overlay.', order:1 },
    { dim:'HEIGHT', name:'Flap Door Height', formula:'OH + 2 * O', cat:'DOOR', desc:'OH = Opening height, O = Overlay.', order:2 },
  ],
  // ── DRAWER BOX METHODS ──
  'DrawerBox_FBBetweenSides': [
    { dim:'WIDTH', name:'Drawer Box Overall Width', formula:'OW - SD', cat:'DRAWER_BOX', desc:'OW = Opening width, SD = Slide deduction (total clearance for both drawer slides).', order:1 },
    { dim:'DEPTH', name:'Drawer Box Depth', formula:'D - BT - FC - RC', cat:'DRAWER_BOX', desc:'D = Cabinet depth, BT = Back thickness, FC = Front clearance, RC = Rear clearance.', order:2 },
    { dim:'HEIGHT', name:'Drawer Box Height', formula:'OH - TC - BC', cat:'DRAWER_BOX', desc:'OH = Visible front height, TC = Top clearance inside, BC = Bottom clearance inside.', order:3 },
    { dim:'WIDTH', name:'Drawer Side Length', formula:'D - BT - FC - RC', cat:'DRAWER_BOX', desc:'Side length = Box depth. Same as drawer box depth.', order:4 },
    { dim:'WIDTH', name:'Drawer Front/Back Length', formula:'OW - SD - 2 * DBT', cat:'DRAWER_BOX', desc:'OW = Opening, SD = Slide deduction, DBT = Drawer box material thickness. Front/back fit between sides.', order:5 },
  ],
  'DrawerBox_SidesBetweenFB': [
    { dim:'WIDTH', name:'Drawer Box Overall Width', formula:'OW - SD', cat:'DRAWER_BOX', desc:'OW = Opening width, SD = Slide deduction.', order:1 },
    { dim:'DEPTH', name:'Drawer Box Depth', formula:'D - BT - FC - RC', cat:'DRAWER_BOX', desc:'D = Depth, BT = Back, FC = Front clearance, RC = Rear clearance.', order:2 },
    { dim:'WIDTH', name:'Drawer Side Length', formula:'D - BT - FC - RC - 2 * DBT', cat:'DRAWER_BOX', desc:'Side fits between front and back. Deduct 2× drawer box thickness.', order:3 },
    { dim:'WIDTH', name:'Drawer Front/Back Length', formula:'OW - SD', cat:'DRAWER_BOX', desc:'Front/back run full box width. Sides fit between.', order:4 },
  ],
  // ── DRAWER BOTTOM METHODS ──
  'DrawerBottom_Flush': [
    { dim:'WIDTH', name:'Bottom Width', formula:'OW - SD', cat:'DRAWER_BOX', desc:'Same as drawer box width. Nailed/screwed to underside.', order:1 },
    { dim:'DEPTH', name:'Bottom Depth', formula:'D - BT - FC - RC', cat:'DRAWER_BOX', desc:'Same as drawer box depth.', order:2 },
  ],
  'DrawerBottom_Dado': [
    { dim:'WIDTH', name:'Bottom Width (Dado)', formula:'OW - SD - 2 * DBT + 2 * GB', cat:'DRAWER_BOX', desc:'OW = Opening, SD = Slide deduction, DBT = Box thickness, GB = Groove depth. Panel extends into grooves.', order:1 },
    { dim:'DEPTH', name:'Bottom Depth (Dado)', formula:'D - BT - FC - RC - 2 * DBT + 2 * GB', cat:'DRAWER_BOX', desc:'Box depth minus box material plus groove extensions on each side.', order:2 },
  ],
  'DrawerBottom_AppliedUnder': [
    { dim:'WIDTH', name:'Bottom Width', formula:'OW - SD', cat:'DRAWER_BOX', desc:'Same as box outer width. Screwed under the box.', order:1 },
    { dim:'DEPTH', name:'Bottom Depth', formula:'D - BT - FC - RC', cat:'DRAWER_BOX', desc:'Same as box outer depth.', order:2 },
  ],
};

async function main() {
  console.log('🔧 Seeding construction methods & formulas...\n');

  for (const m of METHODS) {
    const method = await prisma.constructionMethod.upsert({
      where: { tenantId_code: { tenantId: TENANT, code: m.code } },
      update: { name: m.name, category: m.category, description: m.description },
      create: { tenantId: TENANT, code: m.code, name: m.name, category: m.category, description: m.description },
    });

    const formulas = FORMULAS[m.code];
    if (!formulas) continue;

    // Delete existing formulas for this method, then re-create
    await prisma.formulaPreset.deleteMany({ where: { constructionMethodId: method.id } });

    for (const f of formulas) {
      await prisma.formulaPreset.create({
        data: {
          tenantId: TENANT,
          constructionMethodId: method.id,
          dimension: f.dim,
          name: f.name,
          formula: f.formula,
          partCategory: f.cat || null,
          description: f.desc,
          displayOrder: f.order,
        },
      });
    }

    console.log(`  ✅ ${m.name} (${m.category}) — ${formulas.length} formulas`);
  }

  const methodCount = await prisma.constructionMethod.count({ where: { tenantId: TENANT } });
  const formulaCount = await prisma.formulaPreset.count({ where: { tenantId: TENANT } });
  console.log(`\n🎉 Done! ${methodCount} methods, ${formulaCount} formulas total.\n`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
