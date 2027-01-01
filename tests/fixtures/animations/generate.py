"""Regenerate original tiny animation fixtures (optional Pillow only)."""
from pathlib import Path
from PIL import Image, ImageDraw
root = Path(__file__).resolve().parent
# APNG has partial alpha, an empty intermediate frame and a smaller final shape.
frames = [Image.new('RGBA',(8,6),(0,0,0,0)) for _ in range(3)]
ImageDraw.Draw(frames[0]).rectangle((1,1,4,3),fill=(255,0,77,128))
ImageDraw.Draw(frames[0]).point((2,2),fill=(255,241,232,255))
ImageDraw.Draw(frames[2]).rectangle((4,2,6,4),fill=(41,173,255,255))
frames[0].save(root/'original-alpha.apng',format='PNG',save_all=True,
               append_images=frames[1:],duration=[125,250,500],loop=3,
               disposal=[0,0,0],blend=[0,0,0])
# GIF uses indexed opaque colors or transparent index zero. Original moving
# pixel robot silhouettes with three distinct delays and a finite loop count.
gif_frames=[]
palette=[0,0,0,255,0,77,0,228,54,41,173,255,255,241,232]+[0]*(768-15)
for n in range(3):
    image=Image.new('P',(8,6),0);image.putpalette(palette)
    draw=ImageDraw.Draw(image);x=n
    draw.rectangle((x+1,0,x+4,2),fill=n+1)
    draw.point((x+2,1),fill=4)
    draw.rectangle((x+2,3,x+3,4),fill=n+1)
    draw.point((x+1,5),fill=n+1)
    gif_frames.append(image)
gif_frames[0].save(root/'original-robot.gif',save_all=True,append_images=gif_frames[1:],
                  duration=[80,120,240],loop=2,transparency=0,disposal=2,optimize=False)
gif_frames[0].save(root/'original-static.gif',transparency=0,optimize=True)
