// Streaming, dependency-free PDF writer. Page images contain native-rendered CJK text.
function bytes(value) {
  // WeChat may return an ArrayBuffer from another JavaScript context.
  // instanceof fails for those buffers even though Uint8Array can read them.
  if (Object.prototype.toString.call(value) === '[object ArrayBuffer]') return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (typeof value === 'string') return Uint8Array.from(value, c => c.charCodeAt(0) & 255);
  throw Error('PDF 二进制数据格式不正确');
}
function create(write){let offset=0,count=0,started=false;const positions=[],pages=[];
 async function emit(value){const data=bytes(value);await write(data);offset+=data.byteLength;}
 async function object(id,parts){positions[id]=offset;await emit(id+' 0 obj\n');for(const part of parts)await emit(part);await emit('\nendobj\n');}
 return {
 async addPage(jpeg,width,height){if(!started){await emit('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');started=true;}
  const data=bytes(jpeg);if(data[0]!==255||data[1]!==216)throw Error('PDF 页面图片编码失败');
  const image=3+count*3,content=image+1,page=image+2;const stream='q\n595 0 0 842 0 0 cm\n/Im0 Do\nQ\n';
  await object(image,['<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+data.length+' >>\nstream\n',data,'\nendstream']);
  await object(content,['<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream']);
  await object(page,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 '+image+' 0 R >> >> /Contents '+content+' 0 R >>']);pages.push(page);count++;
 },
 async finish(){if(!count)throw Error('没有可导出的页面');await object(1,['<< /Type /Catalog /Pages 2 0 R >>']);await object(2,['<< /Type /Pages /Count '+count+' /Kids ['+pages.map(id=>id+' 0 R').join(' ')+'] >>']);
  const xref=offset,total=3+count*3;await emit('xref\n0 '+total+'\n0000000000 65535 f \n');for(let id=1;id<total;id++)await emit(String(positions[id]).padStart(10,'0')+' 00000 n \n');await emit('trailer\n<< /Size '+total+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');return {pages:count,bytes:offset};
 }};
}
module.exports={create};
