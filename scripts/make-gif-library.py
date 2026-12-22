"""Original hand-drawn vector-style GIF stickers; no external assets or requests."""
from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
import math,io,json,base64
packs=[('heart','Sending love','Love','heart','#fae2ed'),('hug','Big hug','Love','bunny','#f3e7fb'),('hello','Hello!','Greetings','cat','#fcebdc'),('good-morning','Good morning','Greetings','sun','#fff0d6'),('good-night','Good night','Greetings','moon','#e7e5fa'),('thank-you','Thank you','Kindness','flower','#e9f4e3'),('proud','So proud of you','Kindness','star','#fff0da'),('you-got-this','You got this','Kindness','star','#fce4f0'),('yay','Yay!','Reactions','party','#fde8ef'),('laugh','Haha!','Reactions','laugh','#fff0d7'),('wow','Wow!','Reactions','wow','#f1e7fa'),('sad','Sending comfort','Reactions','sad','#e3edf8'),('thinking','Thinking…','Reactions','thought','#e7f2ef'),('sleepy','So sleepy','Reactions','moon','#f0e5f8'),('coffee','Coffee time','Everyday','coffee','#f8e9df'),('flowers','Flowers for you','Everyday','flower','#fce9f1'),('rainbow','A little sunshine','Everyday','rainbow','#e8f3fa'),('sparkle','Sparkly vibes','Everyday','sparkle','#f1e3fa'),('okay','Okay!','Reactions','check','#e7f4e8'),('celebrate','Celebrate!','Reactions','party','#ffe6d9')]
def b64(b):return base64.b64encode(b).decode()
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',13)
ink='#735064';pink='#df7ca8';cream='#fff9f9'
def heart(d,x,y,s,c):
 pts=[(x+s*math.sin(t)**3,y-s*(13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t))/16) for t in [i*math.pi/30 for i in range(60)]]
 d.polygon(pts,fill=c)
def star(d,x,y,s,c):
 pts=[(x+math.cos(-math.pi/2+i*math.pi/5)*s*(1 if i%2==0 else .44),y+math.sin(-math.pi/2+i*math.pi/5)*s*(1 if i%2==0 else .44))for i in range(10)];d.polygon(pts,fill=c)
def ellipse(d,x,y,r,c):d.ellipse((x-r,y-r,x+r,y+r),fill=c)
def frame(label,kind,bg,n):
 im=Image.new('RGB',(192,86),bg);d=ImageDraw.Draw(im);t=n/12*math.tau;x=96;y=34+math.sin(t)*3;z=math.sin(t);q=math.cos(t)
 d.rounded_rectangle((4,4,187,81),radius=15,outline='#fff9fc',width=2)
 for i in range(4):
  sx=17+i*52;sy=19+(i%2)*26+math.sin(t+i)*4;star(d,sx,sy,4+q, '#ffffff')
 if kind=='heart':
  heart(d,x,y,20+2*z,pink);heart(d,x-30,y-5,6,'#ebabc9');heart(d,x+30,y+3,7,'#ebabc9')
 elif kind in ('cat','bunny','laugh','wow','sad'):
  if kind=='cat':
   d.polygon([(x-22,y-8),(x-22,y-29),(x-4,y-15)],fill='#fff5e3',outline=ink);d.polygon([(x+22,y-8),(x+22,y-29),(x+4,y-15)],fill='#fff5e3',outline=ink)
  if kind=='bunny':
   d.ellipse((x-19,y-40,x-4,y+2),fill=cream,outline=ink);d.ellipse((x+4,y-40,x+19,y+2),fill=cream,outline=ink)
  d.rounded_rectangle((x-25,y-17,x+25,y+18),radius=18,fill=cream,outline=ink,width=2)
  for xx in (x-12,x+12):
   if kind=='laugh':d.arc((xx-5,y-4,xx+5,y+5),180,360,fill=ink,width=2)
   else:ellipse(d,xx,y-2,2,ink)
   ellipse(d,xx+(-5 if xx<x else 5),y+6,3,'#f3bfce')
  if kind=='wow':ellipse(d,x,y+7,4,ink)
  elif kind=='sad':d.arc((x-6,y+5,x+6,y+14),180,360,fill=ink,width=2);ellipse(d,x+18,y+8+(n%4),3,'#8dc6ea')
  else:d.arc((x-6,y+1,x+6,y+10),0,180,fill=ink,width=2)
  if kind=='bunny':heart(d,x,y+16,10,pink)
  if kind=='cat':d.line((x+28,y+10,x+37,y+1+z*6),fill=ink,width=4)
 elif kind=='sun':
  for i in range(12):
   a=i*math.tau/12+t*.3;d.line((x+math.cos(a)*20,y+math.sin(a)*20,x+math.cos(a)*25,y+math.sin(a)*25),fill='#e8a94b',width=3)
  ellipse(d,x,y,17,'#ffd77d')
 elif kind=='moon':
  ellipse(d,x,y,22,'#ecc777');ellipse(d,x+9,y-7,20,bg);star(d,x+25,y-8,6+z,'#e3ac56')
 elif kind=='flower':
  for k in range(6):
   a=k*math.tau/6+t*.14;ellipse(d,x+math.cos(a)*12,y+math.sin(a)*12,9,'#ebaccd')
  ellipse(d,x,y,7,'#efc477');d.line((x,y+20,x,y+26),fill='#94ba86',width=3)
 elif kind in ('star','sparkle'):star(d,x,y,23+z*2,'#efc779');star(d,x+29,y-8,7,'#d798d4');star(d,x-29,y+7,6,'#dfa2c1')
 elif kind=='party':
  d.polygon([(x-23,y+19),(x-10,y-12),(x+10,y+6)],fill='#eba3bd',outline=ink)
  for i,c in enumerate(['#c898df','#e8b254','#8ac0a6','#ec90b3','#96bce8']):
   a=-2+i*.55;xx=x+math.cos(a)*(21+3*z);yy=y+math.sin(a)*(22+4*z);d.rounded_rectangle((xx-3,yy-3,xx+3,yy+3),radius=1,fill=c)
 elif kind=='coffee':
  d.rounded_rectangle((x-19,y-7,x+16,y+18),radius=6,fill=cream,outline=ink,width=2);d.arc((x+12,y-3,x+29,y+13),270,90,fill=ink,width=3);d.ellipse((x-15,y-9,x+12,y-2),fill='#b58374');
  for i in [-8,4]:d.arc((x+i-4+z*3,y-27,x+i+5+z*3,y-11),100,260,fill='#c8a9b5',width=2)
 elif kind=='rainbow':
  for i,c in enumerate(['#eab3c9','#f6cc92','#e9e1a3','#b7dcb6','#b9cff1']):r=25-i*4;d.arc((x-r,y-r+8,x+r,y+r+8),180,360,fill=c,width=4)
  for xx in [x-22,x+22]:ellipse(d,xx,y+8,7,cream)
 elif kind=='thought':
  d.rounded_rectangle((x-26,y-15,x+26,y+16),radius=13,fill=cream,outline=ink);ellipse(d,x-17,y+21,4,cream)
  for i in range(3):ellipse(d,x+(i-1)*11,y,3+(1 if (n//3)%3==i else 0),pink)
 elif kind=='check':
  ellipse(d,x,y,22,'#a8d4a9');d.line((x-10,y,x-3,y+8,x+13,y-10),fill='#487855',width=5,joint='curve')
 d.rounded_rectangle((14,63,178,81),radius=8,fill='#fff9fc');d.text((96,72),label,anchor='mm',font=font,fill=ink)
 return im
out={}
for ident,label,category,kind,bg in packs:
 source=[frame(label,kind,bg,n).resize((160,72),Image.Resampling.NEAREST) for n in range(0,12,2)];palette=source[0].quantize(colors=16);frames=[im.quantize(palette=palette,dither=Image.Dither.NONE) for im in source];buf=io.BytesIO();frames[0].save(buf,format='GIF',save_all=True,append_images=frames[1:],duration=180,loop=0,optimize=True,disposal=1)
 poster=io.BytesIO();frames[0].save(poster,format='PNG',optimize=True)
 out[ident]={'label':label,'category':category,'gif':'data:image/gif;base64,'+b64(buf.getvalue()),'still':'data:image/png;base64,'+b64(poster.getvalue())}
Path('web/gif-catalog.js').write_text('// Original JourStory stickers. Identical self-hosted catalogue for every user.\nconst GIF_CATALOG=Object.freeze('+json.dumps(out,separators=(',',':'),ensure_ascii=False)+');\n')
print('Built',len(out),'GIFs;',Path('web/gif-catalog.js').stat().st_size,'bytes')
