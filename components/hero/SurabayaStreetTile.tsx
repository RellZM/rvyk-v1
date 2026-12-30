// Deterministic seamless Surabaya roadside street tile (752x46 city pixels).
// Exact 3 shops : 6 houses (1 : 2) ratio using 100% CSS custom properties for safe SVG <use>.

export const SURABAYA_STREET = { w: 752, h: 46 } as const;

const WARKOP_RIBS = Array.from({ length: 17 }, (_, i) => 104 + i * 4);
const WARTEG_GROUT_X = [195, 200, 205, 210, 215, 220, 225];
const HOUSE_B_SLATS_X = [9, 13, 17, 21];
const HOUSE_B_RAILING_X = [31, 36, 41, 46, 51, 56, 60];
const HOUSE_C_PICKETS_X = [7, 10, 13, 16, 19, 22, 46, 49, 52, 55, 58, 61];
const HOUSE_C_GATE_X = [29, 32, 35, 38];
const HOUSE_E_ROOF_STEPS = [0, 1, 2, 3, 4];

function StreetAlley({
  x,
  width,
  hasLamp = false,
  bushOffset = 2,
}: {
  x: number;
  width: number;
  hasLamp?: boolean;
  bushOffset?: number;
}) {
  const bushW = Math.min(9, Math.max(4, width - (hasLamp ? 9 : 5)));
  const postX = x + Math.floor(width / 2);
  const lampX = x + width - 6;

  return (
    <>
      <rect x={x} y={38} width={width} height={8} fill="var(--shop-wall-shade)" />
      <rect x={x} y={37} width={width} height={1} fill="var(--shop-trim)" />
      <rect x={postX} y={38} width={1} height={8} fill="var(--shop-frame)" />
      <rect x={x + bushOffset} y={34} width={bushW} height={4} fill="var(--shop-foliage)" />
      <rect
        x={x + bushOffset + 1}
        y={32}
        width={Math.max(2, bushW - 3)}
        height={3}
        fill="var(--shop-foliage)"
      />
      {hasLamp && (
        <>
          <rect x={lampX} y={20} width={2} height={26} fill="var(--shop-frame)" />
          <rect x={lampX - 3} y={20} width={5} height={1} fill="var(--shop-frame)" />
          <rect x={lampX - 3} y={21} width={2} height={2} fill="var(--warkop-bulb)" />
        </>
      )}
    </>
  );
}

/** Archetype A (w=68): Classic 1-story gable house with left porch & right double window. */
function HouseA({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      {/* Stepped tiled gable roof */}
      <rect x={12} y={12} width={44} height={2} fill="var(--house-roof-tile)" />
      <rect x={12} y={12} width={44} height={1} fill="var(--house-roof-shade)" />
      <rect x={8} y={14} width={52} height={2} fill="var(--house-roof-tile)" />
      <rect x={4} y={16} width={60} height={3} fill="var(--house-roof-tile)" />
      <rect x={4} y={17} width={60} height={1} fill="var(--house-roof-shade)" />
      <rect x={0} y={19} width={68} height={3} fill="var(--house-roof-tile)" />
      <rect x={0} y={21} width={68} height={1} fill="var(--house-roof-shade)" />
      <rect x={2} y={22} width={64} height={2} fill="var(--house-wall-shade)" />

      {/* Main plaster wall & plinth */}
      <rect x={3} y={24} width={62} height={22} fill="var(--house-wall)" />
      <rect x={3} y={24} width={2} height={22} fill="var(--house-wall-alt)" />
      <rect x={63} y={24} width={2} height={22} fill="var(--house-wall-alt)" />
      <rect x={3} y={43} width={62} height={3} fill="var(--house-wall-shade)" />

      {/* Left covered porch (teras) */}
      <rect x={5} y={24} width={24} height={20} fill="var(--house-wall-alt)" />
      <rect x={6} y={24} width={2} height={20} fill="var(--shop-trim)" />
      <rect x={8} y={38} width={9} height={6} fill="var(--house-wall-shade)" />
      <rect x={8} y={37} width={9} height={1} fill="var(--shop-trim)" />
      <rect x={10} y={34} width={5} height={3} fill="var(--shop-foliage)" />
      <rect x={11} y={33} width={3} height={1} fill="var(--shop-foliage)" />
      {/* Porch lamp & front wooden door */}
      <rect x={14} y={25} width={2} height={2} fill="var(--warkop-bulb)" />
      <rect x={18} y={29} width={9} height={16} fill="var(--shop-frame)" />
      <rect x={19} y={30} width={7} height={2} fill="var(--shop-glass)" />
      <rect x={19} y={33} width={7} height={12} fill="var(--house-door)" />
      <rect x={24} y={39} width={1} height={1} fill="var(--warkop-bulb)" />
      <rect x={17} y={45} width={11} height={1} fill="var(--shop-trim)" />

      {/* Right double window with ventilation slots */}
      <rect x={36} y={26} width={20} height={1} fill="var(--shop-frame)" />
      <rect x={34} y={28} width={25} height={11} fill="var(--shop-frame)" />
      <rect x={35} y={29} width={11} height={9} fill="var(--shop-glass)" />
      <rect x={47} y={29} width={11} height={9} fill="var(--shop-glass)" />
      <rect x={35} y={36} width={11} height={2} fill="var(--shop-glass-dim)" />
      <rect x={47} y={36} width={11} height={2} fill="var(--shop-glass-dim)" />
      <rect x={36} y={30} width={3} height={2} fill="var(--shop-glass-glint)" />
      <rect x={48} y={30} width={3} height={2} fill="var(--shop-glass-glint)" />
      <rect x={33} y={39} width={27} height={2} fill="var(--shop-trim)" />
    </g>
  );
}

/** Archetype B (w=64): Minimalist flat-roof 2-story house with right balcony & left wood slats. */
function HouseB({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      {/* Flat parapet roof slab */}
      <rect x={2} y={6} width={60} height={3} fill="var(--house-roof-flat)" />
      <rect x={2} y={6} width={60} height={1} fill="var(--shop-trim)" />
      <rect x={3} y={9} width={58} height={1} fill="var(--shop-frame)" />

      {/* Upper story wall */}
      <rect x={4} y={10} width={56} height={16} fill="var(--house-wall)" />
      <rect x={4} y={10} width={24} height={16} fill="var(--house-wall-alt)" />

      {/* Left vertical timber slats (kisi kayu) */}
      <rect x={8} y={12} width={16} height={13} fill="var(--house-wall-shade)" />
      {HOUSE_B_SLATS_X.map((sx) => (
        <rect key={sx} x={sx} y={12} width={2} height={13} fill="var(--house-door)" />
      ))}

      {/* Right 2nd-floor balcony & sliding glass door */}
      <rect x={31} y={12} width={25} height={12} fill="var(--shop-frame)" />
      <rect x={32} y={13} width={11} height={11} fill="var(--shop-glass)" />
      <rect x={44} y={13} width={11} height={11} fill="var(--shop-glass)" />
      <rect x={33} y={14} width={3} height={2} fill="var(--shop-glass-glint)" />
      <rect x={45} y={14} width={3} height={2} fill="var(--shop-glass-glint)" />
      <rect x={30} y={20} width={31} height={1} fill="var(--house-fence)" />
      {HOUSE_B_RAILING_X.map((rx) => (
        <rect key={rx} x={rx} y={21} width={1} height={3} fill="var(--house-fence)" />
      ))}
      <rect x={29} y={24} width={33} height={2} fill="var(--house-roof-flat)" />

      {/* Lower story wall & balcony shadow */}
      <rect x={4} y={26} width={56} height={20} fill="var(--house-wall-alt)" />
      <rect x={4} y={26} width={56} height={2} fill="var(--house-wall-shade)" />
      <rect x={4} y={44} width={56} height={2} fill="var(--house-wall-shade)" />

      {/* Ground floor wide window & planter */}
      <rect x={9} y={30} width={19} height={10} fill="var(--shop-frame)" />
      <rect x={10} y={31} width={17} height={8} fill="var(--shop-glass)" />
      <rect x={18} y={31} width={1} height={8} fill="var(--shop-frame)" />
      <rect x={10} y={37} width={17} height={2} fill="var(--shop-glass-dim)" />
      <rect x={11} y={32} width={3} height={2} fill="var(--shop-glass-glint)" />
      <rect x={9} y={41} width={19} height={3} fill="var(--shop-foliage)" />
      <rect x={8} y={43} width={21} height={3} fill="var(--house-fence)" />

      {/* Ground floor door & right concrete pillar */}
      <rect x={35} y={30} width={11} height={16} fill="var(--shop-frame)" />
      <rect x={36} y={31} width={6} height={15} fill="var(--house-door)" />
      <rect x={43} y={31} width={2} height={13} fill="var(--shop-glass)" />
      <rect x={54} y={28} width={6} height={18} fill="var(--house-wall-shade)" />
      <rect x={51} y={29} width={2} height={2} fill="var(--warkop-bulb)" />
    </g>
  );
}

/** Archetype C (w=70): Javanese hipped-roof (limasan) house with front iron fence & tropical foliage. */
function HouseC({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      {/* Limasan hipped roof */}
      <rect x={20} y={10} width={30} height={3} fill="var(--house-roof-tile)" />
      <rect x={20} y={10} width={30} height={1} fill="var(--house-roof-shade)" />
      <rect x={12} y={13} width={46} height={3} fill="var(--house-roof-tile)" />
      <rect x={12} y={14} width={46} height={1} fill="var(--house-roof-shade)" />
      <rect x={4} y={16} width={62} height={4} fill="var(--house-roof-tile)" />
      <rect x={4} y={18} width={62} height={1} fill="var(--house-roof-shade)" />
      <rect x={1} y={20} width={68} height={2} fill="var(--house-roof-shade)" />

      {/* Symmetrical facade wall */}
      <rect x={5} y={22} width={60} height={24} fill="var(--house-wall)" />
      <rect x={5} y={22} width={60} height={2} fill="var(--house-wall-shade)" />
      <rect x={5} y={24} width={3} height={22} fill="var(--house-wall-alt)" />
      <rect x={62} y={24} width={3} height={22} fill="var(--house-wall-alt)" />

      {/* Left window */}
      <rect x={11} y={27} width={13} height={10} fill="var(--shop-frame)" />
      <rect x={12} y={28} width={11} height={8} fill="var(--shop-glass)" />
      <rect x={17} y={28} width={1} height={8} fill="var(--shop-frame)" />
      <rect x={12} y={34} width={11} height={2} fill="var(--shop-glass-dim)" />
      <rect x={13} y={29} width={2} height={2} fill="var(--shop-glass-glint)" />

      {/* Center doorway */}
      <rect x={29} y={27} width={12} height={17} fill="var(--shop-frame)" />
      <rect x={30} y={28} width={10} height={2} fill="var(--shop-glass)" />
      <rect x={30} y={31} width={10} height={13} fill="var(--house-door)" />
      <rect x={34} y={25} width={2} height={2} fill="var(--warkop-bulb)" />

      {/* Right window */}
      <rect x={46} y={27} width={13} height={10} fill="var(--shop-frame)" />
      <rect x={47} y={28} width={11} height={8} fill="var(--shop-glass)" />
      <rect x={52} y={28} width={1} height={8} fill="var(--shop-frame)" />
      <rect x={47} y={34} width={11} height={2} fill="var(--shop-glass-dim)" />
      <rect x={48} y={29} width={2} height={2} fill="var(--shop-glass-glint)" />

      {/* Tropical yard foliage behind front fence */}
      <rect x={6} y={34} width={8} height={5} fill="var(--shop-foliage)" />
      <rect x={8} y={32} width={5} height={3} fill="var(--shop-foliage)" />
      <rect x={56} y={33} width={9} height={6} fill="var(--shop-foliage)" />
      <rect x={58} y={30} width={5} height={4} fill="var(--shop-foliage)" />

      {/* Front iron fence with masonry gate piers */}
      <rect x={1} y={43} width={68} height={3} fill="var(--house-wall-shade)" />
      <rect x={1} y={37} width={4} height={9} fill="var(--house-wall-shade)" />
      <rect x={1} y={36} width={4} height={1} fill="var(--shop-trim)" />
      <rect x={24} y={37} width={3} height={9} fill="var(--house-wall-shade)" />
      <rect x={24} y={36} width={3} height={1} fill="var(--shop-trim)" />
      <rect x={43} y={37} width={3} height={9} fill="var(--house-wall-shade)" />
      <rect x={43} y={36} width={3} height={1} fill="var(--shop-trim)" />
      <rect x={65} y={37} width={4} height={9} fill="var(--house-wall-shade)" />
      <rect x={65} y={36} width={4} height={1} fill="var(--shop-trim)" />
      <rect x={5} y={38} width={19} height={1} fill="var(--house-fence)" />
      <rect x={46} y={38} width={19} height={1} fill="var(--house-fence)" />
      <rect x={27} y={39} width={16} height={1} fill="var(--house-fence)" />
      {HOUSE_C_PICKETS_X.map((px) => (
        <rect key={px} x={px} y={39} width={1} height={4} fill="var(--house-fence)" />
      ))}
      {HOUSE_C_GATE_X.map((gx) => (
        <rect key={gx} x={gx} y={40} width={1} height={5} fill="var(--house-fence)" />
      ))}
    </g>
  );
}

/** Archetype D (w=68): House with left side-terrace canopy, center entrance & wide right window. */
function HouseD({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      {/* Main pitched roof on center-right */}
      <rect x={25} y={12} width={36} height={3} fill="var(--house-roof-tile)" />
      <rect x={25} y={12} width={36} height={1} fill="var(--house-roof-shade)" />
      <rect x={20} y={15} width={46} height={4} fill="var(--house-roof-tile)" />
      <rect x={20} y={17} width={46} height={1} fill="var(--house-roof-shade)" />
      <rect x={18} y={19} width={50} height={2} fill="var(--house-roof-shade)" />

      {/* Main house wall */}
      <rect x={20} y={21} width={45} height={25} fill="var(--house-wall)" />
      <rect x={20} y={21} width={45} height={2} fill="var(--house-wall-shade)" />
      <rect x={20} y={43} width={45} height={3} fill="var(--house-wall-shade)" />

      {/* Left side terrace with small canopy */}
      <rect x={2} y={24} width={18} height={2} fill="var(--house-roof-flat)" />
      <rect x={1} y={26} width={19} height={1} fill="var(--house-roof-shade)" />
      <rect x={3} y={27} width={2} height={19} fill="var(--house-fence)" />
      <rect x={5} y={27} width={15} height={19} fill="var(--house-wall-alt)" />
      <rect x={5} y={27} width={15} height={2} fill="var(--house-wall-shade)" />
      <rect x={7} y={38} width={11} height={2} fill="var(--house-door)" />
      <rect x={8} y={40} width={1} height={6} fill="var(--shop-frame)" />
      <rect x={16} y={40} width={1} height={6} fill="var(--shop-frame)" />
      <rect x={6} y={33} width={5} height={4} fill="var(--shop-foliage)" />
      <rect x={7} y={31} width={3} height={2} fill="var(--shop-foliage)" />
      <rect x={1} y={44} width={19} height={2} fill="var(--house-wall-shade)" />

      {/* Center front door & porch lamp */}
      <rect x={24} y={26} width={2} height={2} fill="var(--warkop-bulb)" />
      <rect x={28} y={28} width={11} height={17} fill="var(--shop-frame)" />
      <rect x={29} y={29} width={9} height={2} fill="var(--shop-glass)" />
      <rect x={29} y={32} width={9} height={13} fill="var(--house-door)" />
      <rect x={36} y={38} width={1} height={1} fill="var(--warkop-bulb)" />
      <rect x={27} y={45} width={13} height={1} fill="var(--shop-trim)" />

      {/* Right large picture window & low hedge */}
      <rect x={44} y={27} width={17} height={11} fill="var(--shop-frame)" />
      <rect x={45} y={28} width={15} height={9} fill="var(--shop-glass)" />
      <rect x={52} y={28} width={1} height={9} fill="var(--shop-frame)" />
      <rect x={45} y={35} width={15} height={2} fill="var(--shop-glass-dim)" />
      <rect x={46} y={29} width={3} height={2} fill="var(--shop-glass-glint)" />
      <rect x={54} y={29} width={3} height={2} fill="var(--shop-glass-glint)" />
      <rect x={43} y={38} width={19} height={2} fill="var(--shop-trim)" />
      <rect x={46} y={41} width={13} height={4} fill="var(--shop-foliage)" />
    </g>
  );
}

/** Archetype E (w=60): Compact 1.5-story mezzanine house with single-slope shed roof. */
function HouseE({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      {/* Rising wall under single-slope roof */}
      {HOUSE_E_ROOF_STEPS.map((i) => (
        <rect
          key={`wall-${i}`}
          x={Math.max(2, i * 12)}
          y={20 - i * 2}
          width={58 - Math.max(2, i * 12)}
          height={26 + i * 2}
          fill="var(--house-wall)"
        />
      ))}
      <rect x={2} y={28} width={56} height={18} fill="var(--house-wall-alt)" />
      <rect x={2} y={43} width={56} height={3} fill="var(--house-wall-shade)" />

      {/* Single-slope stepped roof rising left to right */}
      {HOUSE_E_ROOF_STEPS.map((i) => (
        <g key={`roof-${i}`}>
          <rect
            x={i * 12}
            y={17 - i * 2}
            width={12}
            height={3}
            fill="var(--house-roof-tile)"
          />
          <rect
            x={i * 12}
            y={19 - i * 2}
            width={12}
            height={1}
            fill="var(--house-roof-shade)"
          />
        </g>
      ))}

      {/* Upper mezzanine clerestory window & concrete ledge */}
      <rect x={32} y={16} width={21} height={6} fill="var(--shop-frame)" />
      <rect x={33} y={17} width={19} height={4} fill="var(--shop-glass)" />
      <rect x={42} y={17} width={1} height={4} fill="var(--shop-frame)" />
      <rect x={34} y={18} width={3} height={1} fill="var(--shop-glass-glint)" />
      <rect x={27} y={24} width={32} height={2} fill="var(--house-roof-flat)" />

      {/* Ground floor door with small flat awning */}
      <rect x={7} y={27} width={13} height={2} fill="var(--house-roof-flat)" />
      <rect x={8} y={29} width={11} height={16} fill="var(--shop-frame)" />
      <rect x={9} y={30} width={9} height={15} fill="var(--house-door)" />
      <rect x={16} y={38} width={1} height={1} fill="var(--warkop-bulb)" />
      <rect x={7} y={45} width={13} height={1} fill="var(--shop-trim)" />

      {/* Twin vertical windows + front garden planter */}
      <rect x={25} y={29} width={12} height={11} fill="var(--shop-frame)" />
      <rect x={26} y={30} width={10} height={9} fill="var(--shop-glass)" />
      <rect x={26} y={37} width={10} height={2} fill="var(--shop-glass-dim)" />
      <rect x={27} y={31} width={2} height={2} fill="var(--shop-glass-glint)" />

      <rect x={41} y={29} width={12} height={11} fill="var(--shop-frame)" />
      <rect x={42} y={30} width={10} height={9} fill="var(--shop-glass)" />
      <rect x={42} y={37} width={10} height={2} fill="var(--shop-glass-dim)" />
      <rect x={43} y={31} width={2} height={2} fill="var(--shop-glass-glint)" />

      <rect x={24} y={41} width={30} height={3} fill="var(--shop-foliage)" />
      <rect x={23} y={43} width={32} height={3} fill="var(--house-fence)" />
    </g>
  );
}

/** Seamless Surabaya street tile (752x46): 6 houses + 3 shops (1 : 2 ratio) & alleys. */
export function SurabayaStreetTile() {
  return (
    <>
      {/* Left edge alley (0..8) seamless with right edge alley (742..752) */}
      <StreetAlley x={0} width={8} bushOffset={2} />

      {/* Slot 1 (8..76, w=68): Rumah A */}
      <HouseA x={8} />
      <StreetAlley x={76} width={16} bushOffset={3} />

      {/* Slot 2 (92..166, w=74): Minimarket (original x: 10..84 shifted +82) */}
      <g transform="translate(82 0)">
        <rect x={68} y={7} width={8} height={5} fill="var(--shop-frame)" />
        <rect x={69} y={8} width={6} height={3} fill="var(--shop-wall-light)" />
        <rect x={70} y={8} width={3} height={3} fill="var(--shop-wall-shade)" />
        <rect x={76} y={10} width={1} height={2} fill="var(--shop-frame)" />
        <rect x={12} y={12} width={70} height={2} fill="var(--shop-roof)" />
        <rect x={10} y={14} width={74} height={8} fill="var(--shop-frame)" />
        <rect x={11} y={15} width={72} height={4} fill="var(--shop-trim)" />
        <rect x={25} y={16} width={9} height={2} fill="var(--mini-stripe-1)" />
        <rect x={36} y={16} width={8} height={2} fill="var(--shop-frame)" />
        <rect x={46} y={16} width={10} height={2} fill="var(--shop-frame)" />
        <rect x={58} y={16} width={7} height={2} fill="var(--mini-stripe-2)" />
        <rect x={11} y={19} width={72} height={1} fill="var(--mini-stripe-1)" />
        <rect x={11} y={20} width={72} height={1} fill="var(--mini-stripe-2)" />
        <rect x={11} y={21} width={72} height={1} fill="var(--mini-stripe-3)" />
        <rect x={12} y={22} width={70} height={1} fill="var(--shop-roof)" />
        <rect x={12} y={23} width={70} height={23} fill="var(--shop-wall-light)" />
        <rect x={12} y={23} width={3} height={23} fill="var(--shop-wall-mid)" />
        <rect x={79} y={23} width={3} height={23} fill="var(--shop-wall-mid)" />
        <rect x={12} y={44} width={70} height={2} fill="var(--shop-wall-shade)" />
        <rect x={16} y={28} width={10} height={17} fill="var(--shop-frame)" />
        <rect x={17} y={30} width={8} height={11} fill="var(--mini-cooler)" />
        <rect x={18} y={31} width={2} height={4} fill="var(--shop-glass-glint)" />
        <rect x={17} y={33} width={8} height={1} fill="var(--shop-frame)" />
        <rect x={17} y={37} width={8} height={1} fill="var(--shop-frame)" />
        <rect x={17} y={42} width={8} height={2} fill="var(--shop-wall-shade)" />
        <rect x={30} y={26} width={18} height={20} fill="var(--shop-frame)" />
        <rect x={32} y={28} width={6} height={16} fill="var(--shop-glass)" />
        <rect x={40} y={28} width={6} height={16} fill="var(--shop-glass)" />
        <rect x={32} y={41} width={6} height={3} fill="var(--shop-glass-dim)" />
        <rect x={40} y={41} width={6} height={3} fill="var(--shop-glass-dim)" />
        <rect x={33} y={29} width={2} height={3} fill="var(--shop-glass-glint)" />
        <rect x={41} y={29} width={2} height={3} fill="var(--shop-glass-glint)" />
        <rect x={37} y={35} width={1} height={3} fill="var(--shop-frame)" />
        <rect x={40} y={35} width={1} height={3} fill="var(--shop-frame)" />
        <rect x={52} y={26} width={25} height={15} fill="var(--shop-frame)" />
        <rect x={53} y={27} width={23} height={13} fill="var(--shop-glass)" />
        <rect x={64} y={27} width={1} height={13} fill="var(--shop-frame)" />
        <rect x={54} y={34} width={9} height={1} fill="var(--shop-glass-dim)" />
        <rect x={54} y={37} width={9} height={1} fill="var(--shop-glass-dim)" />
        <rect x={66} y={34} width={9} height={1} fill="var(--shop-glass-dim)" />
        <rect x={66} y={37} width={9} height={1} fill="var(--shop-glass-dim)" />
        <rect x={55} y={28} width={3} height={2} fill="var(--shop-glass-glint)" />
        <rect x={54} y={30} width={2} height={2} fill="var(--shop-glass-glint)" />
        <rect x={67} y={28} width={3} height={2} fill="var(--shop-glass-glint)" />
        <rect x={52} y={41} width={25} height={3} fill="var(--shop-wall-mid)" />
      </g>
      <StreetAlley x={166} width={18} hasLamp bushOffset={2} />

      {/* Slot 3 (184..248, w=64): Rumah B */}
      <HouseB x={184} />
      <StreetAlley x={248} width={16} bushOffset={3} />

      {/* Slot 4 (264..334, w=70): Rumah C */}
      <HouseC x={264} />
      <StreetAlley x={334} width={18} hasLamp bushOffset={2} />

      {/* Slot 5 (352..422, w=70): Warkop (original x: 102..172 shifted +250) */}
      <g transform="translate(250 0)">
        <rect x={104} y={13} width={66} height={5} fill="var(--shop-roof)" />
        <rect x={105} y={11} width={64} height={5} fill="var(--shop-frame)" />
        <rect x={106} y={12} width={62} height={3} fill="var(--warkop-sign-bg)" />
        <rect x={114} y={13} width={14} height={1} fill="var(--warkop-wood)" />
        <rect x={132} y={13} width={12} height={1} fill="var(--warkop-wood)" />
        <rect x={148} y={13} width={11} height={1} fill="var(--warkop-wood)" />
        <rect x={102} y={17} width={70} height={5} fill="var(--warkop-canopy)" />
        {WARKOP_RIBS.map((rx) => (
          <rect key={rx} x={rx} y={17} width={2} height={6} fill="var(--warkop-canopy-shade)" />
        ))}
        <rect x={102} y={22} width={70} height={1} fill="var(--warkop-canopy-shade)" />
        <rect x={105} y={23} width={64} height={23} fill="var(--warkop-interior)" />
        <rect x={105} y={23} width={64} height={2} fill="var(--warkop-interior-shade)" />
        <rect x={105} y={23} width={3} height={23} fill="var(--warkop-interior-shade)" />
        <rect x={166} y={23} width={3} height={23} fill="var(--warkop-interior-shade)" />
        <rect x={110} y={29} width={24} height={1} fill="var(--warkop-wood)" />
        <rect x={112} y={27} width={2} height={2} fill="var(--warkop-sign-bg)" />
        <rect x={116} y={27} width={2} height={2} fill="var(--shop-glass-glint)" />
        <rect x={121} y={27} width={3} height={2} fill="var(--warkop-sign-bg)" />
        <rect x={127} y={27} width={2} height={2} fill="var(--shop-glass-glint)" />
        <rect x={122} y={23} width={1} height={3} fill="var(--shop-frame)" />
        <rect x={121} y={26} width={3} height={2} fill="var(--warkop-bulb)" />
        <rect x={150} y={23} width={1} height={3} fill="var(--shop-frame)" />
        <rect x={149} y={26} width={3} height={2} fill="var(--warkop-bulb)" />
        <rect x={104} y={23} width={2} height={23} fill="var(--shop-frame)" />
        <rect x={135} y={23} width={1} height={23} fill="var(--shop-frame)" />
        <rect x={169} y={23} width={2} height={23} fill="var(--shop-frame)" />
        <rect x={107} y={37} width={27} height={9} fill="var(--warkop-wood)" />
        <rect x={106} y={36} width={29} height={1} fill="var(--shop-trim)" />
        <rect x={109} y={31} width={12} height={5} fill="var(--shop-frame)" />
        <rect x={110} y={32} width={10} height={4} fill="var(--shop-glass)" />
        <rect x={111} y={32} width={3} height={2} fill="var(--shop-glass-glint)" />
        <rect x={125} y={33} width={3} height={3} fill="var(--shop-trim)" />
        <rect x={140} y={37} width={14} height={2} fill="var(--warkop-wood)" />
        <rect x={142} y={39} width={1} height={7} fill="var(--shop-frame)" />
        <rect x={151} y={39} width={1} height={7} fill="var(--shop-frame)" />
        <rect x={143} y={35} width={2} height={2} fill="var(--warkop-bulb)" />
        <rect x={149} y={35} width={2} height={2} fill="var(--warkop-bulb)" />
        <rect x={138} y={41} width={18} height={2} fill="var(--warkop-wood)" />
        <rect x={140} y={43} width={1} height={3} fill="var(--shop-frame)" />
        <rect x={153} y={43} width={1} height={3} fill="var(--shop-frame)" />
        <rect x={158} y={42} width={3} height={3} fill="var(--shop-frame)" />
        <rect x={165} y={42} width={3} height={3} fill="var(--shop-frame)" />
        <rect x={158} y={38} width={8} height={4} fill="var(--shop-wall-shade)" />
        <rect x={164} y={35} width={3} height={3} fill="var(--shop-frame)" />
        <rect x={167} y={37} width={1} height={1} fill="var(--warkop-bulb)" />
      </g>
      <StreetAlley x={422} width={16} bushOffset={3} />

      {/* Slot 6 (438..506, w=68): Rumah D */}
      <HouseD x={438} />
      <StreetAlley x={506} width={16} bushOffset={4} />

      {/* Slot 7 (522..582, w=60): Rumah E */}
      <HouseE x={522} />
      <StreetAlley x={582} width={18} hasLamp bushOffset={2} />

      {/* Slot 8 (600..656, w=56): Warteg (original x: 188..244 shifted +412) */}
      <g transform="translate(412 0)">
        <rect x={192} y={12} width={48} height={2} fill="var(--warteg-roof)" />
        <rect x={188} y={14} width={56} height={3} fill="var(--warteg-roof)" />
        <rect x={188} y={17} width={56} height={1} fill="var(--shop-frame)" />
        <rect x={190} y={18} width={52} height={28} fill="var(--shop-wall-mid)" />
        <rect x={196} y={15} width={40} height={5} fill="var(--shop-frame)" />
        <rect x={197} y={16} width={38} height={3} fill="var(--warteg-sign-bg)" />
        <rect x={202} y={17} width={8} height={1} fill="var(--warteg-neon)" />
        <rect x={213} y={17} width={8} height={1} fill="var(--warteg-neon)" />
        <rect x={224} y={17} width={6} height={1} fill="var(--warteg-neon)" />
        <rect x={192} y={21} width={48} height={3} fill="var(--warteg-neon-glow)" />
        <rect x={194} y={22} width={44} height={1} fill="var(--warteg-neon)" />
        <rect x={193} y={25} width={16} height={11} fill="var(--shop-frame)" />
        <rect x={194} y={26} width={14} height={9} fill="var(--shop-glass)" />
        <rect x={195} y={27} width={3} height={2} fill="var(--shop-glass-glint)" />
        <rect x={194} y={30} width={14} height={1} fill="var(--shop-frame)" />
        <rect x={196} y={29} width={4} height={1} fill="var(--warteg-neon)" />
        <rect x={202} y={29} width={4} height={1} fill="var(--shop-glass-dim)" />
        <rect x={196} y={33} width={4} height={1} fill="var(--shop-glass-dim)" />
        <rect x={202} y={33} width={4} height={1} fill="var(--warteg-neon)" />
        <rect x={211} y={25} width={16} height={11} fill="var(--shop-frame)" />
        <rect x={212} y={26} width={14} height={9} fill="var(--shop-glass)" />
        <rect x={213} y={27} width={3} height={2} fill="var(--shop-glass-glint)" />
        <rect x={212} y={30} width={14} height={1} fill="var(--shop-frame)" />
        <rect x={214} y={29} width={4} height={1} fill="var(--shop-glass-dim)" />
        <rect x={220} y={29} width={4} height={1} fill="var(--warteg-neon)" />
        <rect x={214} y={33} width={4} height={1} fill="var(--warteg-neon)" />
        <rect x={220} y={33} width={4} height={1} fill="var(--shop-glass-dim)" />
        <rect x={190} y={36} width={39} height={10} fill="var(--warteg-tile)" />
        <rect x={190} y={39} width={39} height={1} fill="var(--warteg-tile-grout)" />
        <rect x={190} y={42} width={39} height={1} fill="var(--warteg-tile-grout)" />
        <rect x={190} y={45} width={39} height={1} fill="var(--warteg-tile-grout)" />
        {WARTEG_GROUT_X.map((gx) => (
          <rect key={gx} x={gx} y={36} width={1} height={10} fill="var(--warteg-tile-grout)" />
        ))}
        <rect x={230} y={25} width={11} height={21} fill="var(--shop-frame)" />
        <rect x={232} y={26} width={5} height={20} fill="var(--warkop-interior-shade)" />
        <rect x={237} y={26} width={3} height={20} fill="var(--warteg-door-leaf)" />
        <rect x={238} y={36} width={1} height={1} fill="var(--warteg-neon)" />
      </g>
      <StreetAlley x={656} width={16} bushOffset={3} />

      {/* Slot 9 (672..742, w=70): Rumah C #2 */}
      <HouseC x={672} />

      {/* Right edge alley (742..752) seamless with left edge alley (0..8) */}
      <StreetAlley x={742} width={10} bushOffset={2} />
    </>
  );
}
