# Noblesville 3D

A high-definition, explorable 3D map of Noblesville, Indiana in one offline HTML file.

**Open `noblesville-3d.html` in a current desktop browser** (Chrome, Edge, Firefox or Safari). Double-click it: no server,
install or internet connection is needed. The file is large (about 97 MB), so give it a few seconds to open.

It covers a 14.7 × 14.7 km square: all of Noblesville plus Morse Reservoir, Ruoff Music Center, Hamilton Town Center and
Conner Prairie. Inside are 48,112 structures (363,000 individual roof faces and 34,576 rooftop units), 582,000 trees, 48,700
parked cars, 16,669 road and path segments, 68 bridges and about 4,000 named places.

Roof fit was checked on 1,589 buildings in 29 randomly chosen tiles of the finished map: the typical height error is 2.1 cm, and
97% of laser points are within 20 cm of the model. This compares the roofs with the same scan they were built from, so it shows
how closely they follow the scan; it is not an independent survey.

## What is measured and what is not

| Part | Source |
| --- | --- |
| Building outlines | Overture Maps footprints (OpenStreetMap, Esri Community Maps and others) |
| Roof shapes, ridges, heights, dormers, rooftop units | Fitted to the February 2024 LiDAR scan of Hamilton County (USGS 3DEP) |
| Roof and ground pictures | State of Indiana aerial photos, March 2026 and 2025, corrected for building lean and building shadows. 15 cm per pixel downtown, around landmarks and in the densest neighbourhoods, 30 cm in other built-up areas, 60 cm in open country |
| Wall colours | Sampled from the sliver of wall visible in the photos for about a third of structures, otherwise borrowed from similar buildings nearby |
| Garage doors | Placed where the driveway meets the house |
| Trees | Position, height and crown width from LiDAR |
| Parked cars | Detected in the LiDAR near roads and parking areas (so, where cars stood that day in 2024); a few are misidentified objects |
| Terrain and bridges | LiDAR elevation |
| **Windows, doors, siding and brick pattern, shop fronts** | **Generated to suit the building type, not surveyed** |
| **978 structures the scan does not cover well, mostly newer than it** | **Real outline, estimated height and roof** |

The Hamilton County Courthouse and Potter's Covered Bridge are modelled by hand from the LiDAR and photos.

## Controls

| Key | Action |
| --- | --- |
| `W A S D` / arrows, mouse | Move / look (click the view to capture the mouse) |
| `1` `2` `3` (or `Tab`) | Walk / Drive / Fly |
| `Shift`, `Space`, `C` | Run or boost, jump / handbrake / climb, descend |
| `V`, `R` | Driver's view, put the car back on the road |
| `M` | Map with click-to-teleport and landmarks |
| `T`, `G` | Time of day, summer or as photographed |
| `L`, `U`, `H` | Labels, hide the interface, help |

Quality (Low to Ultra) is at the bottom right. If it runs slowly, pick a lower one.

## Rebuilding

`build/app/` is the program (three.js r170, bundled with esbuild) and `build/data/` is the Python pipeline. The data folder is
set in `build/data/cfg.py`. Order: `ov.py`, `getdem.py`, `getimg.py`, `getimg15.py`, `getlaz.py` (downloads, roughly 20 GB in
total), `demmos.py`, `mos.py`, `cplx.py`, `ptile.py` (roof fitting), `lcars.py`, `bstage.py` (walls and colours), the `pack_*.py`
scripts, `bridges.py`, `tiles.py` (photo tiles) and `bundle.py`.

## Credits

LiDAR and terrain: USGS 3D Elevation Program and the State of Indiana. Aerial photos: Indiana Geographic Information Office.
Footprints, roads and places: © OpenStreetMap contributors, Overture Maps Foundation, Esri Community Maps (ODbL / CDLA).
three.js is MIT licensed.
