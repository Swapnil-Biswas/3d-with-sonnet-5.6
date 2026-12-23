import { geoEquirectangular, geoPath, geoGraticule10 } from 'd3-geo';
import { feature } from 'topojson-client';
import land from 'world-atlas/land-50m.json';

const landFeature = feature(land, land.objects.land);

/** Equirectangular drawing helpers for globes, sized w x h = 2:1. */
export function mapContext(ctx, w, h) {
  const projection = geoEquirectangular()
    .scale(w / (Math.PI * 2))
    .translate([w / 2, h / 2]);
  const path = geoPath(projection, ctx);
  return {
    projection,
    land() {
      ctx.beginPath();
      path(landFeature);
    },
    graticule() {
      ctx.beginPath();
      path(geoGraticule10());
    },
    point(lon, lat) {
      return projection([lon, lat]);
    },
  };
}
