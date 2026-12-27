// Signed distance to the buoyant envelope, with positive distances inside.
float envelope(vec3 p) {
    if(any(greaterThan(abs(p),vec3(1.28,.8,.8)))) return -.128;
    return (field(p * vec3(.390625,.625,.625) + .5) * 255. - 128.) * .001;
}

float sampleCloud(vec3 p, bool fine){
    vec3 q = p + shift;
    vec4 curl = turbulence(q * .84) - .5;
    vec4 eddies = turbulence(q.yzx * 2.31) - .5;
    float fray = smoothstep(.084,.382,eddies.x+.38*curl.z+.062*p.y) + smoothstep(.68,1.17,abs(p.x));
    vec3 warped = p + .087*curl.xyz + (.035+.042*fray)*eddies.zxy;
    float body = envelope(warped) + .085*curl.w + .043*eddies.w - .027*fray;
    if(body < -.038) return 0.;
    vec4 micro = turbulence((q.zxy + .039*eddies.xyz) * 5.93) - .5;
    body += (.032+.026*fray)*micro.w + (.011+.023*fray)*micro.x;
    if (fine) {
        vec4 dust = turbulence((q + .018*micro.xyz) * 16.81) - .5;
        body += (.015+.031*fray)*dust.w + (.009+.011*fray)*dust.y;
        body += (.008+.027*fray)*(turbulence(q*38.79).w-.5);
    }
    return smoothstep(-.014,.029,body) * clamp(.74+curl.x*.68+micro.z*.31,.26,1.);
}

// Three extinction scales approximate forward scattering deep in the
// cloud, between billows and on the sun-facing edges.
float illumination(vec3 p, vec3 L, float jitter, bool fast) {
    float stepSize = fast ? .022 : .011;
    float t = .001;
    float thickness = 0.;
    for(int i=0; i<11; i++){
        vec3 h = p + L*(t + stepSize*(.32+.34*jitter));
        if(envelope(h)>-.085) thickness += stepSize*sampleCloud(h,i<3 && !fast);
        t += stepSize;
        stepSize *= fast ? 1.69 : 1.49;
        if(t > 1.65 || thickness>.91) break;
    }
    return exp(-thickness*77.)*.54 + exp(-thickness*11.)*.35 + exp(-thickness*2.1)*.11;
}

// Inverse Y rotation keeps the density, turbulence and shadows together.
// Both rays and the world-space light enter the same cloud coordinates.
uniform vec2 orbit;
vec3 localPoint(vec3 p){
    return vec3(dot(orbit,vec2(p.x,-p.z)),p.y,dot(orbit,p.zx));
}

// Orthographic rays start on the near face. Output packs sunlight,
// sky visibility, scattered depth and optical alpha, in premultiplied form.
vec4 integrate(vec2 uv, vec3 L, float jitter, float stride, bool fast){
    L=localPoint(L);
    float depth=dot(abs(orbit),vec2(.8,1.28));
    float z=depth - jitter*stride;
    vec4 result=vec4(0.);
    float trans=1.;
    for(int i=0; i<560; i++) {
        vec3 p=localPoint(vec3(uv,z));
        float shell=envelope(p);
        if(shell<-.078){
            z-=max(stride,(-shell-.062)*.76);
        } else {
            float mass=sampleCloud(p,!fast);
            if(mass>.002){
                float a=1.-exp(-mass*stride*82.);
                float direct=illumination(p,L,jitter,fast);
                float sky=clamp(.46+.68*p.y+.22*z - .98*envelope(p+localPoint(vec3(0.,.133,.04))),.02,1.);
                result+=vec4(direct,sky,p.z+.5,1.)*(trans*a);
                trans*=1.-a;
            }
            z-=stride;
        }
        if(z< -depth || trans<.006) break;
    }
    return result;
}
