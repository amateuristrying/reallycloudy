// Build the repeatable four-channel noise tile used for turbulent advection and erosion.
// clang++ -O3 -std=c++17 tools/noise.cpp -o /tmp/noise && /tmp/noise > dist/curl.bin
#include <cmath>
#include <algorithm>
#include <cstdint>
#include <cstdio>
using namespace std;
constexpr int N=80;
uint32_t hash3(int x,int y,int z,int k,int n){
    uint32_t s=(x+n)%n*1597334677u ^ (y+n)%n*3812015801u ^ (z+n)%n*2798796415u ^ k*2208267139u;
    s=(s^(s>>16))*0x7feb352du;s=(s^(s>>15))*0x846ca68bu;return s^(s>>16);
}
float fade(float x){return x*x*x*(10+x*(6*x-15));}
float perlin(float x,float y,float z,int n,int seed){
    x*=n;y*=n;z*=n; int X=x,Y=y,Z=z; x-=X;y-=Y;z-=Z;
    float a=fade(x),b=fade(y),c=fade(z),s=0;
    for(int k=0;k<2;k++) for(int j=0;j<2;j++) for(int i=0;i<2;i++){
        int h=hash3(X+i,Y+j,Z+k,seed,n)&15;
        float u=h<8?x-i:y-j,v=h<4?y-j:h==12||h==14?x-i:z-k;
        s+=((h&1?-u:u)+(h&2?-v:v))*(i?a:1-a)*(j?b:1-b)*(k?c:1-c);
    }
    return s;
}
float cellular(float x,float y,float z,int n){
    x*=n;y*=n;z*=n;int X=x,Y=y,Z=z;x-=X;y-=Y;z-=Z;
    float f=1.4;
    for(int k=-1;k<=1;k++)for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
        auto h=hash3(X+i,Y+j,Z+k,56,n);
        float u=i+(h&1023)/1024.f-x, v=j+((h>>10)&1023)/1024.f-y, w=k+((h>>20)&1023)/1024.f-z;
        f=min(f,u*u+v*v+w*w);
    }
    return sqrt(f);
}
int main(){
    auto write=[](float x){putchar(int(clamp(0.5f+x,0.f,1.f)*255.f+0.5f));};
    for(int z=0;z<N;z++)for(int y=0;y<N;y++)for(int x=0;x<N;x++){
        float a=float(x)/N,b=float(y)/N,c=float(z)/N;
        for(int k=1;k<=3;k++)write(.61f*(perlin(a,b,c,5,k)+.49f*perlin(a,b,c,10,k+3)+.25f*perlin(a,b,c,20,k+6)+.13f*perlin(a,b,c,40,k+9)));
        write(1.04f*(.525f-.63f*cellular(a,b,c,7)-.25f*cellular(a,b,c,14)-.12f*cellular(a,b,c,28)));
    }
}
