const assert=require('assert'),vm=require('vm'),writer=require('../miniprogram/utils/pdf-writer');
(async()=>{
 let chunks=[];const pdf=writer.create(async b=>chunks.push(Buffer.from(b)));
 await assert.rejects(pdf.addPage(Buffer.from('bad'),1,1),/编码/);
 // A separate writer after the intentionally invalid input.
 chunks=[];const valid=writer.create(async b=>chunks.push(Buffer.from(b)));
 for(let i=0;i<3;i++)await valid.addPage(i===0?vm.runInNewContext('new Uint8Array([255,216,255,217]).buffer'):Buffer.from([255,216,255,217]),10,20);
 const result=await valid.finish(),data=Buffer.concat(chunks),text=data.toString('latin1');assert.equal(result.pages,3);assert.equal(result.bytes,data.length);
 const start=Number(text.match(/startxref\n(\d+)/)[1]);assert.equal(text.slice(start,start+4),'xref');
 const entries=text.slice(start).split('\n').slice(3,14);entries.forEach((line,i)=>assert.equal(text.slice(Number(line.slice(0,10)),Number(line.slice(0,10))+String(i+1).length+6),(i+1)+' 0 obj'));
 assert(text.includes('/Count 3'));console.log('✓ 流式 PDF 字节数、三页引用和 xref 偏移正确，拒绝非法页面');
})().catch(e=>{console.error(e);process.exitCode=1});
