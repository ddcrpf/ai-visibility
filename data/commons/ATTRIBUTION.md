# City list attribution

The worldwide city list in `cities.json` is adapted from the GeoNames `cities15000` extract.

- Source: [GeoNames](https://www.geonames.org/), file [cities15000.zip](https://download.geonames.org/export/dump/cities15000.zip)
- Licence: [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/)
- Credit: GeoNames geographical database, https://www.geonames.org/ — CC BY 4.0

GeoNames allows reuse, including commercial use, when credit is given. The data is provided as is.

This repository keeps each city's GeoNames id, name, ASCII name, country code, country name, first-level administrative area, coordinates and population. Alternate names and the other GeoNames fields are dropped. Country names come from GeoNames `countryInfo.txt`. Administrative area names come from GeoNames `admin1CodesASCII.txt`. Both of those files are under the same CC BY 4.0 licence.

Rebuild the file with `scripts/build-commons-cities.ts`. The download step is in that script's header comment.
