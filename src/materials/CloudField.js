// Shared normalized cloud volume for sky radiance and direct-sun visibility.
export const CLOUD_FIELD = `
        float hashS(vec2 p){
          p=fract(p*vec2(127.1,311.7));p+=dot(p,p+34.5);return fract(p.x*p.y);
        }
        float noiseS(vec2 p){
          vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
          return mix(mix(hashS(i),hashS(i+vec2(1,0)),f.x),mix(hashS(i+vec2(0,1)),hashS(i+1.),f.x),f.y);
        }
        float cloudShape(vec2 p){
          return .57*noiseS(p)+.29*noiseS(p*2.12+7.2)+.14*noiseS(p*4.15-4.3);
        }
        float densityAt(vec3 p){
          float profile=smoothstep(0.,.23,p.y)*(1.-smoothstep(.63,1.,p.y));
          return smoothstep(.50,.76,cloudShape(p.xz+p.y*vec2(.18,-.24)))*profile;
        }

        // Horizontal space has a fixed world origin. Both the view ray and the
        // sun ray intersect this deck at 420 m + layerFraction * 92 m.
        vec3 cloudPoint(vec3 origin,vec3 ray,float z,float windTime){
          float t=max(0.,420.+92.*z-origin.y)/max(.09,ray.y);
          vec2 p=(origin.xz+ray.xz*t)*.00305+vec2(windTime*.004,windTime*.0015);
          return vec3(p.x,z,p.y);
        }
`;
