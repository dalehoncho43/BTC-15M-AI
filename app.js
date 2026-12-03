const $=id=>document.getElementById(id);
const KALSHI='https://btc-kalshi-proxy.nickwhitley43.workers.dev';
const BINANCE='https://btc-kalshi-proxy.nickwhitley43.workers.dev/api/v3';
let market=null, candles=[], latestSignal=null, btc=0;
const money=n=>n==null?'—':'$'+Number(n).toLocaleString('en-US',{maximumFractionDigits:2});
const cents=n=>n==null?'—':(Number(n)*100).toFixed(1)+'¢';
const fmtTime=s=>s?new Date(s).toLocaleTimeString(): '—';
async function json(url){const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status+' '+url);return r.json();}
function quote(m,side){let v=m?.[side+'_ask_dollars'];if(v==null&&m?.[side+'_ask']!=null)v=Number(m[side+'_ask'])/100;return v==null?null:Number(v);}
async function loadBTC(){
 const [p,k]=await Promise.all([
  json(BINANCE+'/ticker/price?symbol=BTCUSDT'),
  json(BINANCE+'/klines?symbol=BTCUSDT&interval=1m&limit=30')
 ]);
 btc=Number(p.price);candles=k.map(x=>({t:x[0],o:+x[1],h:+x[2],l:+x[3],c:+x[4],v:+x[5]}));
 computeSignal();if(market){const strike=market.floor_strike??market.strike_price??market.strike;$('distance').textContent=strike==null?'Target not available':'Distance from target: '+money(Math.abs(btc-strike));}
 computeSignal();
}
async function loadMarket(){
 const d=await json(KALSHI+'/markets?series_ticker=KXBTC15M&status=open&limit=20');
 const arr=d.markets||[];
 const now=Date.now();
 market=arr.find(m=>{
 const close=new Date(m.close_time).getTime();
 return m.status==='active'&&close>now;
 });
 if(!market)throw Error('No open BTC 15-minute market found');
 $('marketTitle').textContent=market.title||'BTC 15-minute market';
 const strike=market.floor_strike??market.strike_price??market.strike;
 $('strike').textContent=strike==null?'Not posted':money(strike);
 $('distance').textContent=strike==null?'Target not available':'Distance from target: '+money(Math.abs(btc-strike));
 const yes=quote(market,'yes'),no=quote(market,'no');
 $('yesQuote').textContent=cents(yes);$('noQuote').textContent=cents(no);
 $('yesExit').textContent=yes==null?'—':cents(yes*1.12);$('noExit').textContent=no==null?'—':cents(no*1.12);
 $('closeAt').textContent='Closes '+fmtTime(market.close_time);$('record').disabled=!latestSignal;
}
function computeSignal(){
 if(candles.length<8)return;
 const closes=candles.map(x=>x.c), last=closes.at(-1), ago=closes.at(-6);
 const mom=(last/ago-1)*100;
 const returns=[];for(let i=1;i<closes.length;i++)returns.push((closes[i]/closes[i-1]-1)*100);
 const mean=returns.reduce((a,b)=>a+b,0)/returns.length;
 const vol=Math.sqrt(returns.reduce((a,b)=>a+(b-mean)**2,0)/returns.length);
 const raw=Math.max(-1,Math.min(1,mom/(Math.max(vol,.003)*3)));
 const up=Math.round((50+raw*18)*10)/10,down=100-up;
 const call=up>=55?'UP':up<=45?'DOWN':up>=50?'LEAN UP':'LEAN DOWN';
 $('signal').textContent=call==='UP'?'AI PREDICTION: UP ⬆️':'AI PREDICTION: DOWN ⬇️';$('upProb').textContent=up.toFixed(1)+'%';$('downProb').textContent=down.toFixed(1)+'%';
 $('signal').textContent=call==='UP'?'AI PREDICTION: UP ⬆️':'AI PREDICTION: DOWN ⬇️';$('signalUp').textContent='UP '+up.toFixed(1)+'%';$('signalDown').textContent='DOWN '+down.toFixed(1)+'%';$('tradeSignal').textContent=up>=55?'BUY UP ⬆️':up<=45?'BUY DOWN ⬇️':'WAIT ⏳';
 $('signalReason').textContent='UP '+up.toFixed(1)+'% · DOWN '+down.toFixed(1)+'% · 5-minute momentum '+mom.toFixed(3)+'% · 1m volatility '+vol.toFixed(3)+'%. ';$('tradeReason').textContent=up>=55?'AI confidence favors UP':up<=45?'AI confidence favors DOWN':'Confidence is too close — WAIT';
 $('record').disabled=!market;
}
function countdown(){if(!market?.close_time)return;const ms=new Date(market.close_time).getTime()-Date.now();if(ms<=0){$('countdown').textContent='CLOSED';return;}const s=Math.floor(ms/1000);$('countdown').textContent=String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');}
function journal(){let rows=JSON.parse(localStorage.getItem('btc15m_journal')||'[]');let graded=rows.filter(x=>x.result),wins=graded.filter(x=>x.result===x.call).length;$('nSignals').textContent=rows.length;$('nGraded').textContent=graded.length;$('nWins').textContent=wins;$('winRate').textContent=graded.length?(wins/graded.length*100).toFixed(1)+'%':'—';$('journal').innerHTML=rows.slice().reverse().slice(0,30).map(x=>`<tr><td>${new Date(x.time).toLocaleTimeString()}</td><td>${x.ticker}</td><td>${x.call}</td><td>${x.up.toFixed(1)}%</td><td>${x.result||'Pending'}</td></tr>`).join('')||'<tr><td colspan="5">No predictions recorded yet.</td></tr>';}
$('record').onclick=()=>{if(!latestSignal||!market)return;let rows=JSON.parse(localStorage.getItem('btc15m_journal')||'[]');if(rows.some(x=>x.ticker===latestSignal.ticker)){alert('This market has already been recorded.');return;}rows.push({...latestSignal,result:null});localStorage.setItem('btc15m_journal',JSON.stringify(rows));journal();};
async function refresh(){let btcOk=true,kalshiOk=true;try{await loadBTC()}catch(e){btcOk=false}try{await loadMarket()}catch(e){kalshiOk=false}$('status').textContent=btcOk&&kalshiOk?'Live data connected':kalshiOk?'Kalshi connected · BTC feed retrying':'Data connection issue';$('status').className=btcOk&&kalshiOk?'pill ok':'pill warn';}
async function refresh(){try{$('status').textContent='Live data connected';$('status').className='pill ok';await Promise.all([loadBTC(),loadMarket()]);}catch(e){$('status').textContent='Data connection issue';$('status').className='pill warn';$('signalReason').textContent=e.message+' — check connection/API availability; no demo data is substituted.';}}
journal();refresh();setInterval(refresh,10000);setInterval(countdown,250);
