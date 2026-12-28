// A picture turned into pixel art: a few large squares in a few colors,
// with a dark rim. It is how an emoji, which every phone draws in its own
// glossy way, becomes a picture in the style of the cats.

export interface PixelArt {
  /** Squares along a side, the rim included. */
  size: number;
  /** One path for each color, in squares. */
  shapes: [color: string, path: string][];
}

export type Color = [red: number, green: number, blue: number];

/** The squares of a picture, row by row; null where there is nothing. */
export type Squares = readonly (readonly (Color | null)[])[];

/** Squares along a side of the picture itself; the rim adds one on each side. */
export const CELLS = 14;
/** A square is in the picture when this much of it is covered. */
const COVERED = 0.42;
const far = (a: Color, b: Color) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

/**
 * `rgba` is a square picture of `side` pixels, four bytes a pixel, on
 * nothing: where it is see-through, there is no picture. Whatever is in it
 * is fitted into the squares, however much room it left around itself.
 * Null when there is nothing in it, or only black: a phone that cannot
 * draw an emoji writes its letters instead, and letters make no picture.
 */
export function pixelArt(rgba: ArrayLike<number>, side: number, cells = CELLS, colors = 6): PixelArt | null {
  const squares = pixelSquares(rgba, side, cells, colors);
  return squares && rimmed(squares);
}

/** The same without its rim, and not yet as something to draw with. */
export function pixelSquares(rgba: ArrayLike<number>, side: number, cells = CELLS, colors = 6): Squares | null {
  // What the picture takes up.
  let [left, top, right, bottom] = [side, side, -1, -1];
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      if (rgba[(y * side + x) * 4 + 3]! <= 24) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) return null;
  const [wide, high] = [right - left + 1, bottom - top + 1];
  const span = Math.max(wide, high);
  const [fromX, fromY, step] = [left - (span - wide) / 2, top - (span - high) / 2, span / cells];

  // Each square has the color of what it covers, if that is enough of it.
  const grid: (Color | null)[][] = [];
  let colorful = false;
  for (let row = 0; row < cells; row += 1) {
    const line: (Color | null)[] = [];
    for (let column = 0; column < cells; column += 1) {
      let [red, green, blue, solid, count] = [0, 0, 0, 0, 0];
      const [x0, x1, y0, y1] = [Math.floor(fromX + column * step), Math.ceil(fromX + (column + 1) * step), Math.floor(fromY + row * step), Math.ceil(fromY + (row + 1) * step)];
      for (let y = y0; y < y1; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          count += 1;
          if (x < 0 || y < 0 || x >= side || y >= side) continue;
          const at = (y * side + x) * 4;
          const alpha = rgba[at + 3]! / 255;
          red += rgba[at]! * alpha;
          green += rgba[at + 1]! * alpha;
          blue += rgba[at + 2]! * alpha;
          solid += alpha;
        }
      }
      if (count === 0 || solid / count < COVERED) { line.push(null); continue; }
      const color: Color = [red / solid, green / solid, blue / solid];
      if (Math.max(...color) > 70) colorful = true;
      // A little more color than the picture had: few squares must say a lot.
      const grey = (color[0] + color[1] + color[2]) / 3;
      line.push(color.map((part) => Math.max(0, Math.min(255, grey + (part - grey) * 1.15))) as Color);
    }
    grid.push(line);
  }
  const filled = grid.flat().filter((color): color is Color => color !== null);
  if (filled.length === 0 || !colorful) return null;

  // A handful of colors for all of it: the ones furthest apart to begin with, then each the middle of the squares nearest to it.
  let palette: Color[] = [filled[0]!];
  while (palette.length < Math.min(colors, filled.length)) {
    let [next, most] = [filled[0]!, -1];
    for (const color of filled) {
      const near = Math.min(...palette.map((known) => far(known, color)));
      if (near > most) { most = near; next = color; }
    }
    if (most <= 0) break;
    palette.push(next);
  }
  const nearestOf = (color: Color) => palette.reduce((best, known, i) => (far(known, color) < far(palette[best]!, color) ? i : best), 0);
  for (let round = 0; round < 6; round += 1) {
    const sums = palette.map(() => [0, 0, 0, 0]);
    for (const color of filled) {
      const sum = sums[nearestOf(color)]!;
      sum[0]! += color[0]; sum[1]! += color[1]; sum[2]! += color[2]; sum[3]! += 1;
    }
    palette = palette.map((known, i) => (sums[i]![3]! > 0 ? [sums[i]![0]! / sums[i]![3]!, sums[i]![1]! / sums[i]![3]!, sums[i]![2]! / sums[i]![3]!] : known));
  }
  return grid.map((line) => line.map((color) => (color ? palette[nearestOf(color)]! : null)));
}

/**
 * A picture drawn by hand, a letter a square: rows of letters, a dot where
 * there is nothing, and the color of each letter as `#rrggbb`. It gets the
 * same dark rim as a picture made of an emoji, so in a list the two are of
 * one kind. For the few emoji whose thin lines don't survive being made
 * into squares.
 */
export function handDrawn(rows: readonly string[], colors: Readonly<Record<string, string>>): PixelArt {
  return rimmed(handSquares(rows, colors));
}

/** The same without its rim. */
export function handSquares(rows: readonly string[], colors: Readonly<Record<string, string>>): Squares {
  const color = (letter: string): Color | null => {
    const hex = colors[letter];
    return hex ? [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)] : null;
  };
  const cells = Math.max(rows.length, ...rows.map((row) => row.length));
  return Array.from({ length: cells }, (_, row) => Array.from({ length: cells }, (_, column) => color(rows[row]?.[column] ?? ".")));
}

/** The squares of a picture with a rim around them: one square in from every edge, and the rim in the dark of whatever it lies against. */
export function withRim(grid: Squares): (Color | null)[][] {
  const cells = grid.length;
  const at = (row: number, column: number) => (row < 0 || column < 0 || row >= cells || column >= cells ? null : grid[row]![column]!);
  return Array.from({ length: cells + 2 }, (_, below) => Array.from({ length: cells + 2 }, (_, across) => {
    const [row, column] = [below - 1, across - 1];
    const inside = at(row, column);
    if (inside) return inside;
    const beside = at(row, column - 1) ?? at(row, column + 1) ?? at(row - 1, column) ?? at(row + 1, column);
    return beside && beside.map((part) => part * 0.42) as Color;
  }));
}

/** A picture with its rim, as something to draw with. */
function rimmed(grid: Squares): PixelArt {
  const squares = withRim(grid).map((line) => line.map((color) => color && `rgb(${color.map(Math.round).join(",")})`));
  const size = squares.length;
  // Squares of one color next to each other in a row are one stroke.
  const paths = new Map<string, string>();
  squares.forEach((line, row) => {
    for (let column = 0; column < size; column += 1) {
      const color = line[column];
      if (!color) continue;
      let run = 1;
      while (column + run < size && line[column + run] === color) run += 1;
      paths.set(color, `${paths.get(color) ?? ""}M${column} ${row}h${run}v1h-${run}z`);
      column += run - 1;
    }
  });
  return { size, shapes: [...paths] };
}

/**
 * `pixelArt` once more, as the text of a script: for a page that is sent as
 * it is, without the app (the page of a split for someone without Telegram),
 * and so has to bring what it runs with it. `nbPixelArt(rgba, side)` gives
 * what `pixelArt(rgba, side)` gives, square for square: the two are held
 * together by a test. In the plain words an old browser knows.
 */
export const PIXEL_ART_SCRIPT = `function nbPixelArt(d,s){var C=${CELLS},l=s,t=s,r=-1,b=-1,x,y,i,j,row,col;
for(y=0;y<s;y++)for(x=0;x<s;x++){if(d[(y*s+x)*4+3]<=24)continue;if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y}
if(r<0)return null;
var w=r-l+1,h=b-t+1,sp=Math.max(w,h),fx=l-(sp-w)/2,fy=t-(sp-h)/2,st=sp/C,g=[],f=[],bright=false;
for(row=0;row<C;row++){var line=[];for(col=0;col<C;col++){
var R=0,G=0,B=0,S=0,n=0,x0=Math.floor(fx+col*st),x1=Math.ceil(fx+(col+1)*st),y0=Math.floor(fy+row*st),y1=Math.ceil(fy+(row+1)*st);
for(y=y0;y<y1;y++)for(x=x0;x<x1;x++){n++;if(x<0||y<0||x>=s||y>=s)continue;var a=(y*s+x)*4,al=d[a+3]/255;R+=d[a]*al;G+=d[a+1]*al;B+=d[a+2]*al;S+=al}
if(n===0||S/n<${COVERED}){line.push(null);continue}
var c=[R/S,G/S,B/S];if(Math.max(c[0],c[1],c[2])>70)bright=true;
var gr=(c[0]+c[1]+c[2])/3;c=[0,1,2].map(function(k){return Math.max(0,Math.min(255,gr+(c[k]-gr)*1.15))});
line.push(c);f.push(c)}g.push(line)}
if(!f.length||!bright)return null;
var far=function(p,q){return (p[0]-q[0])*(p[0]-q[0])+(p[1]-q[1])*(p[1]-q[1])+(p[2]-q[2])*(p[2]-q[2])},pal=[f[0]];
while(pal.length<Math.min(6,f.length)){var next=f[0],most=-1;
for(i=0;i<f.length;i++){var near=Infinity;for(j=0;j<pal.length;j++)near=Math.min(near,far(pal[j],f[i]));if(near>most){most=near;next=f[i]}}
if(most<=0)break;pal.push(next)}
var nearest=function(p){var best=0;for(var k=1;k<pal.length;k++)if(far(pal[k],p)<far(pal[best],p))best=k;return best};
for(var round=0;round<6;round++){var sums=pal.map(function(){return [0,0,0,0]});
for(i=0;i<f.length;i++){var sm=sums[nearest(f[i])];sm[0]+=f[i][0];sm[1]+=f[i][1];sm[2]+=f[i][2];sm[3]++}
pal=pal.map(function(k,m){return sums[m][3]>0?[sums[m][0]/sums[m][3],sums[m][1]/sums[m][3],sums[m][2]/sums[m][3]]:k})}
var q=g.map(function(ln){return ln.map(function(p){return p?pal[nearest(p)]:null})});
var paint=function(p,dk){return "rgb("+[0,1,2].map(function(k){return Math.round(p[k]*dk)}).join(",")+")"};
var size=C+2,sq=[];for(row=0;row<size;row++){sq.push([]);for(col=0;col<size;col++)sq[row].push(null)}
var at=function(rw,cl){return rw<0||cl<0||rw>=C||cl>=C?null:q[rw][cl]};
for(row=0;row<C;row++)for(col=0;col<C;col++)if(q[row][col])sq[row+1][col+1]=paint(q[row][col],1);
for(row=-1;row<=C;row++)for(col=-1;col<=C;col++){if(at(row,col))continue;var bs=at(row,col-1)||at(row,col+1)||at(row-1,col)||at(row+1,col);if(bs)sq[row+1][col+1]=paint(bs,0.42)}
var paths={},order=[];
for(row=0;row<size;row++)for(col=0;col<size;col++){var ink=sq[row][col];if(!ink)continue;var run=1;while(col+run<size&&sq[row][col+run]===ink)run++;
if(!(ink in paths)){paths[ink]="";order.push(ink)}paths[ink]+="M"+col+" "+row+"h"+run+"v1h-"+run+"z";col+=run-1}
return {size:size,shapes:order.map(function(k){return [k,paths[k]]})}}`;
