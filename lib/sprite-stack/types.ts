export type Vec3 = [number, number, number];
export type Mat3 = [
  number, number, number,
  number, number, number,
  number, number, number,
];

export interface ImageLike {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

export interface PartMeta {
  name: string;
  w: number;
  l: number;
  h: number;
  offset: Vec3;
  pivot: Vec3;
  axis: "x" | "y" | "z" | null;
  parent?: string;
  limits?: [number, number];
  initialAngle?: number;
  slices?: string;
  normals?: string;
  emissive?: string;
  materials?: string;
}

export interface AtlasRowMeta {
  y: number;
  w: number;
  l: number;
  h: number;
}

export interface RigAtlasMeta {
  width: number;
  height: number;
  slices: string;
  normals?: string;
  emissive?: string;
  materials?: string;
  parts: Record<string, AtlasRowMeta>;
}

export interface AttachmentMeta {
  part: string;
  local: Vec3;
  world?: Vec3;
  dir?: Vec3;
}

export interface DecalMeta {
  name: string;
  w: number;
  h: number;
  origin: Vec3;
  uAxis: Vec3;
  vAxis: Vec3;
  emissive?: boolean;
  thickness?: number;
  edgeColor?: Vec3;
  part?: string;
  image?: string;
}

export interface WheelPhaseRowMeta {
  phase: number;
  y: number;
  w: number;
  l: number;
  h: number;
}

export interface WheelPhasesMeta {
  width: number;
  height: number;
  slices: string;
  normals?: string;
  materials?: string;
  wheels: Record<string, { count: number; spokes?: number; phases: WheelPhaseRowMeta[] }>;
}

export interface ExpressionsMeta {
  plane: {
    part?: string;
    faceY?: number;
    origin: Vec3;
    uAxis: Vec3;
    vAxis: Vec3;
    w: number;
    h: number;
  };
  files: Record<string, string>;
}

export interface RigMeta {
  version: number;
  bounds: { w: number; l: number; h: number };
  center: Vec3;
  facing?: "+x" | "+y" | "-y" | "-x";
  parts: PartMeta[];
  atlas?: RigAtlasMeta;
  attachments?: Record<string, AttachmentMeta>;
  decals?: DecalMeta[];
  wheelPhases?: WheelPhasesMeta;
  expressions?: ExpressionsMeta;
}

export interface SurfacePoints {
  count: number;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  vi: Int32Array;
}

export interface Volume {
  name: string;
  w: number;
  l: number;
  h: number;
  strideZ: number;
  occCount: number;
  palCount: number;
  palRgb: Uint8Array;
  offset: Vec3;
  pivot: Vec3;
  voxId: Uint16Array | Int32Array;
  vPal: Uint8Array | Uint16Array | Uint32Array;
  vNorm: Int8Array | null;
  vMeta: Uint8Array | null;
  hasSpec: boolean;
  hasEmi: boolean;
  sliceBounds: Int16Array;
  sliceNonEmpty: Uint8Array;
  boundsXZ: Int16Array;
  nonEmptyXZ: Uint8Array;
  boundsYZ: Int16Array;
  nonEmptyYZ: Uint8Array;
  _celLut: Uint32Array | null;
  _celAmb: number;
  _celEmi: number;
  _lazySurf: SurfacePoints | null;
  readonly surf: SurfacePoints;
}

export interface DecodedDecal {
  name: string;
  w: number;
  h: number;
  origin: Vec3;
  uAxis: Vec3;
  vAxis: Vec3;
  emissive: boolean;
  thickness: number;
  edgeColor: Vec3;
  part?: string;
  buf: Uint32Array;
}

export interface DecodedRig {
  meta: RigMeta;
  parts: Record<string, Volume>;
  wheelPhases: Record<string, Volume[]>;
  decals: DecodedDecal[];
  expressions: Record<string, DecodedDecal>;
}

export interface PartState {
  angleDeg?: number;
  visible?: boolean;
  dx?: number;
  dy?: number;
  dz?: number;
  rx?: number;
  ry?: number;
  rz?: number;
}

export interface PartTransform {
  R: Mat3;
  t: Vec3;
  base: Vec3;
  visible: boolean;
}

export interface Stage {
  aw: number;
  ah: number;
  buf32: Uint32Array;
  zBuf: Float32Array;
  idBuf: Uint16Array;
  shBuf: Uint8Array;
  emiBuf: Uint8Array;
  dirtyX0: number;
  dirtyY0: number;
  dirtyX1: number;
  dirtyY1: number;
  _dirtyAll: boolean;
  markDirty(x0: number, y0: number, x1: number, y1: number): void;
  clear(bgCol?: number): void;
  clearFull(bgCol?: number): void;
}

export interface Light {
  lx: number;
  ly: number;
  lz: number;
  hx: number;
  hy: number;
  hz: number;
  sinE: number;
  cosE: number;
  ambient: number;
  emissiveBoost: number;
}

export type ShadeFn = (
  r8: number,
  g8: number,
  b8: number,
  wnx: number,
  wny: number,
  wnz: number,
  matId: number,
  isEmi: number,
  light: Light,
) => number;

export interface VolumeInstance {
  vol?: Volume;
  M: Mat3;
  bx: number;
  by: number;
  bz: number;
  partId?: number;
}

export interface RasterContext {
  originX: number;
  originY: number;
  squash?: number;
  lift?: number;
  light: Light;
  shadeFn?: ShadeFn;
  planeHysteresis?: number;
}

export interface ProjectedPoint {
  /** Display X pixel on the scaled canvas. */
  x: number;
  /** Display Y pixel on the scaled canvas. */
  y: number;
  /** 1x art-pixel X on the stage buffer. */
  artX: number;
  /** 1x art-pixel Y on the stage buffer. */
  artY: number;
  /** Camera depth in art-pixel units. */
  depth: number;
}
