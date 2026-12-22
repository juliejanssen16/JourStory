// Fixed server-defined queries only. Values always remain query parameters.
export function postgresSql(sql){
 let next=0;
 // No application SQL literal contains a question mark; parameters are never interpolated.
 const statement=sql.replace(/\?/g,()=>'$'+(++next));
 return /^INSERT OR IGNORE /i.test(statement)?statement.replace(/^INSERT OR IGNORE /i,'INSERT ')+' ON CONFLICT DO NOTHING':statement;
}
export function pgAdapter(transaction){
 function prepared(sql,args=[]){
  return {sql,args,bind(...a){return prepared(sql,a)},async first(){return (await transaction.unsafe(postgresSql(sql),args))[0]||null},async all(){return {results:[...await transaction.unsafe(postgresSql(sql),args)]}},async run(){return {meta:{changes:Number((await transaction.unsafe(postgresSql(sql),args)).count||0)}}}};
 }
 // The outer request is an actual Postgres transaction; sequential statements here are atomic with it.
 return {prepare:sql=>prepared(sql),async batch(stmts){let result=[];for(const s of stmts)result.push(await s.run());return result}};
}
