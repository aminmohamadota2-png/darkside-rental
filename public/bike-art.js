'use strict';
// Ilustrasi motor (dipakai bila tiada gambar sebenar)
const wheel = (x,r)=>`<circle cx="${x}" cy="${178-r}" r="${r-5}" fill="none" stroke="#0a0708" stroke-width="11"/><circle cx="${x}" cy="${178-r}" r="${r-12}" fill="none" stroke="#8d7f7e" stroke-width="3"/>${[0,72,144,216,288].map(a=>`<path d="M${x} ${178-r}V${190-2*r}" stroke="#8d7f7e" stroke-width="4" transform="rotate(${a} ${x} ${178-r})"/>`).join('')}<circle cx="${x}" cy="${178-r}" r="${r*.32}" fill="#2a2023" stroke="#b9aca8" stroke-width="2"/>`;
function bike(t,c){
 const big=t==='Sport'||t==='Naked',r=big?42:t==='Kapcai'?37:33,y=178-r;
 let s=`<ellipse cx="160" cy="180" rx="140" ry="6" fill="#0a0708" opacity=".55"/>`+wheel(64,r)+wheel(256,r);
 s+=`<path d="M64 ${y} 150 ${y-10}" stroke="#6b5e5f" stroke-width="10" stroke-linecap="round"/><path d="M256 ${y} 218 56" stroke="#c9bdb8" stroke-width="8" stroke-linecap="round"/>`;
 if(big){
  s+=`<path d="M126 90H206L214 138 196 152H142L128 128Z" fill="#2c2327"/><path d="M146 104h48M148 113h48M150 122h48" stroke="#75686a" stroke-width="4"/><circle cx="158" cy="138" r="12" fill="#54484b"/><path d="M190 150H142L104 146" stroke="#8d7f7e" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M58 122 108 138 104 153 56 137Z" fill="#a89b97"/><path d="M58 122 108 138 107 143 57 127Z" fill="#e5dcd7"/>`;
  s+=`<path d="M36 50 92 60 136 74 140 92 104 90Z" fill="${c}"/><path d="M36 50 104 90 140 92 137 84 100 78Z" fill="#000" opacity=".3"/><path d="M80 56Q108 58 138 74L134 80 84 66Z" fill="#0d090a"/>`;
  s+=`<path d="M130 74Q148 42 188 44L212 60 200 94 142 94Z" fill="${c}"/><path d="M130 74Q148 42 188 44L196 49Q156 50 140 78Z" fill="#fff" opacity=".28"/><path d="M142 94 200 94 206 78Q170 88 137 84Z" fill="#000" opacity=".28"/>`;
  if(t==='Sport') s+=`<path d="M194 46 234 50 262 80 236 90 220 140 196 156 140 154 150 138 184 128 180 98Z" fill="${c}"/><path d="M180 98 236 90 220 140 196 156 140 154 150 138 184 128Z" fill="#000" opacity=".25"/><path d="M194 100 226 96 214 124 200 122Z" fill="#0d090a"/><path d="M194 46Q204 24 214 26 230 34 236 51Z" fill="#dfe6ea" opacity=".55"/><path d="M236 62 258 78 238 77Z" fill="#fff2dc"/><path d="M206 50 188 52" stroke="#0d090a" stroke-width="7" stroke-linecap="round"/>`;
  else s+=`<path d="M196 58 222 74 206 104 188 96Z" fill="${c}"/><path d="M214 44 238 48 246 66 232 80 214 74Z" fill="#1a1215"/><path d="M230 52 243 64 232 74Z" fill="#fff2dc"/><path d="M218 50 206 32 188 34" stroke="#0d090a" stroke-width="7" fill="none" stroke-linecap="round"/>`;
  s+=`<path d="M214 104Q252 76 294 106L286 110Q252 90 222 114Z" fill="${c}"/>`;
 }else{
  s+=t==='Kapcai'
  ?`<path d="M122 106H184L190 140 140 146Z" fill="#2c2327"/><path d="M138 116h42M140 126h42" stroke="#75686a" stroke-width="4"/><path d="M42 66 146 78 178 104 202 60 222 52 236 76 200 126 160 116 116 104 60 94Z" fill="${c}"/><path d="M60 94 116 104 160 116 200 126 208 114 164 104 112 92 52 82Z" fill="#000" opacity=".28"/>`
  :`<path d="M44 74 142 82 154 130H198L206 62 226 52 242 84 220 148 132 152 96 122 50 104Z" fill="${c}"/><path d="M50 104 96 122 132 152 220 148 225 134 140 138 104 106 47 90Z" fill="#000" opacity=".28"/>`;
  s+=`<path d="M50 60Q100 54 150 76L144 86 52 72Z" fill="#0d090a"/><path d="M212 46 236 50 244 74 228 72Z" fill="#1a1215"/><path d="M230 53 241 69 229 66Z" fill="#fff2dc"/><path d="M220 50 210 34 194 38" stroke="#0d090a" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M216 112Q254 82 290 112L282 116Q254 96 224 120Z" fill="${c}"/><path d="M58 134 112 142 110 155 58 147Z" fill="#a89b97"/>`;
 }
 return s;
}
