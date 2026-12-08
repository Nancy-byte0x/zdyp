async function call(action,data={}) {
 const response=await require('./cloud').callFunction({name:'community',data:{action,...data}});
 if(!response.result||response.result.error)throw Error(response.result&&response.result.error||'内容校验暂时失败');
 if(action==='checkRecipe'&&response.result.securityPolicy!=='strict-v1')throw Error('内容审核服务尚未更新，请联系管理员后重试');
 return response.result;
}
module.exports={
 myReviews:(offset=0)=>call('myReviews',{offset}),
 myReview:id=>call('myReview',{id}),
 withdrawReview:id=>call('withdrawReview',{id}),
 checkRecipe:recipe=>call('checkRecipe',{recipe}),
 adminStatus:()=>call('adminStatus'),
 reviewList:()=>call('reviewList'),
 reviewDecision:(id,contentHash,status)=>call('reviewDecision',{id,contentHash,status}),
};
