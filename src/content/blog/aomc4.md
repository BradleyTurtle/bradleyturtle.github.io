---
title: 'AoMC x64 Day 4'
description: 'day3'
pubDate: 2026-12-04:21:50:00
tags: ['AoMC', 'coding']
---

### Let's Fix Something
So in the Day 3 post, I mentioned that the call to `WriteConsoleA`
technically should not be passing `NULL` in the fourth param, but
as I began to write this post, I took a look at the [API
doc](https://learn.microsoft.com/en-us/windows/console/writeconsole)
I saw that the parameter was tagged as `[out, optional]` which
means that it **can** be `NULL` after all.

### What I'm Planning
So I'll take this day to take a step back and do some planning. So
now that I've shown some of the process, I should have the
necessary context to justify some of my ideas.

The first thing I want to do is replace the need for using command
line programs to process the source. So I should be able to have a
program that works like this:
```
> trtl day4.hex day4.exe
```
instead of:
```
> findstr /v /b /c:";" day3.hex > out.txt && ^ 
certutil -f -decodehex out.txt day3.exe
```
This new program would do the same exact thing. Namely, it would
strip out the comments and convert the bytes from ASCII to binary
and write out the exe. This program is a nice first step as it's
something I can use and it'll be a stepping stone towards
something more advanced.

### What are the Problems?
So beyond that program, there are some quality of life things I'd
like to improve by introducing some lightweight directives.

#### Byte Layout 

Currently, I have to exhaustively lay out every row of bytes.
```machinecode
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 83 EC 28 B9 F5 FF FF FF FF 15 01 11 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
```

I'm using the comments above to keep things straight. The comments
are eluding to how I'd like the files to look. Here they are again
for reference:
```machinecode
; 200:48 83 EC 28 (sub rsp, 28h)
; :B9 F5 FF FF FF (mov ecx, F5 FF FF FF)  STD_OUTPUT_HANDLE
; :FF 15 01 11 00 00 (call qword ptr [rip + ????]) GetStdHandle 
```
Maybe it would look something like this:
```machinecode
; sub rsp, 28h
:48 83 EC 28 
; mov ecx, 0F5FFFFFFh (STD_OUTPUT_HANDLE)
:B9 F5 FF FF FF 
; call qword ptr [rip + 01101h] (GetStdHandle)
:FF 15 01 11 00 00 
```

Right now there's nothing stopping me from staggering the rows
like this:
```machinecode
 48 83 EC 28 
 B9 F5 FF FF FF 
 FF 15 01 11 00 00 
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
```
But the problem is if I do that, it becomes even more of a
nightmare to calculate RVA's, offsets, etc. Having the rows neatly
aligned on 16 byte boundaries makes identifying the address of a
given byte easy. The downside is that it makes inserting an
instruction above or between existing ones annoying because I have
to shift them down and then re-adjust the rows to align
everything. That brings me to the next problem--they're all kind
of related in a way.

#### Address Calculation 
Right now any time I add additional bytes above instructions
that take displacements, I have to remember to manually update
every single one of them to account for the new offset. Another
problem I haven't demonstrated in this yet but have come across it
previously is there are also a lot of conditional jump targets
that get moved around. I haven't done a negative control flow jump
yet, but displacements are signed. That makes sense, right? How
else would I be able to loop if I could only jump "down" instead
of back up to code that's in the negative direction. 

All this is to say that once the code gets even marginally more
complex, inserting into the middle of existing code involves a
bunch of busy work re-calculating addresses. It's not hard it's
just a matter of having to hunt them all down and manually update
them. I have and will employ strategies to help mitigate this,
like stubbing out any displacements or RVAs to resolve once I'm
ready to run the code. The problem there is it forces me to not
want to test incrementally which makes things really hard when
things don't work. 

The solution for this is a label directive and a few directives
for indicating a relative offset to a given label. For example:
```
mydata:
:11 22 33
; Then you could refer to the label in a 
; disp32 for example:
:77 77
@rel32 mydata
:99
```
Would result in this:
```
11 22 33 77 77 F7 FF FF FF 99
```
After the `77` is the 32 bit hex encoding for `-9`. This would be
calculated using the address of the byte after the four that get
inserted by the `@rel32` directive so that would be at address
`0x09` and then the label is at the top just before the byte at
`0x00`, which gives: `0x00 - 0x09 = 0xF7` (sign extended out to 32
bits). The beauty of this is that I can now move stuff around and
that displacement will automatically be calculated by the `trtl`
program. So this does the RIP-relative calculation for me. Now
there's a problem with this in that the `RIP` target isn't always
immediately after the `disp32`--there can be an immediate. I think
I could add a simple offset expression parser for that so say I
have an 8-bit immediate following a disp32: `@rel32 mydata + 1`
would add an extra `1` to the calculation to get the correct `RIP`
location.

#### Updating Headers and PE Stuff

Labels can also be used as markers for RVAs:
```
:AA BB CC DD 
@rva32 mysection
:77 77
mysection:
:00 11 22 33
```
This would be useful for the PE headers for instance. If a section
moves, I don't need to remember to update the RVA in all the
places. Similarly I can have:

```
:AA BB CC DD 
@file32 mysection
:77 77
mysection:
:00 11 22 33
```
which would place the file offset instead of the RVA.

#### Tracking File vs. Virtual Addresses
So lastly for now I think another challenge is I'm having to add
a bunch of padding manually. This isn't necessarily the biggest
deal. What gets kind of tricky is keeping the mapping of file
offset to RVA in mind when looking at code the thought process
goes like this:
1. What's the file address?
2. What section is it in?
3. What does the PE Header say about the RVA that the section?
4. Translate via (File Addr - File base Addr) + RVA Base.

Same thing goes for calculating displacements that span across
multiple sections. I have to be careful there!

The solution is to add something like this:
```
@map 0200 1000
; these bytes now begin at 0200 in the file and 1000 virtual
:11 22 33 44 55 66 77 88
```

### Plenty TO DO!

So there are a few more things like setting up labels for
un-initialized memory, some expression syntax for the difference
between two labels to calculate sizes for sections or code for
instance and various widths of some of these directives as the
need arises.

But I have my work cut out for me already! And I have to do it all
in the current workflow. So along the way I'll undoubtedly find
new problems to add to the list.
