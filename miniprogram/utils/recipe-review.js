// Image checks are automatic. Keep them out of the user's manual-review history.
async function waitForResult(recipe,{check,active=()=>true,onProcessing=()=>{},pause=ms=>new Promise(r=>setTimeout(r,ms)),attempts=6}){
 let current=recipe;
 for(let attempt=0;attempt<=attempts;attempt++){
  if(!active())return null;
  let result;
  try{result=await check(current);}catch(e){if(!active())return null;throw e;}
  if(!active())return null;
  if(result.recipe)current={...current,...result.recipe};
  if(result.status!=='pending'||!result.automaticPending)return result;
  onProcessing();
  if(attempt===attempts)return result;
  await pause(1500);
 }
}
module.exports={waitForResult};
