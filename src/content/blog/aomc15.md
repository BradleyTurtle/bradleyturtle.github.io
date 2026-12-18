---
title: 'AoMC x64 Day 15'
description: 'day15'
pubDate: 2026-12-15
tags: ['AoMC', 'coding']
---

### Writing Output 
In the last post I alluded to the fact that I should be able to
squeeze the remaining code into the existing `.text` section.
So I started looking at it and realized I didn't have enough
contiguous space to do so. So then I looked at shaving some bytes
off of the existing code. I ended up following that path by
refactoring some of the error condition code that was basically
all repeating the same task of printing a string and calling exit
process. This did work but unfortunately the biggest instructions
in terms of bytes were the `lea` instructions to load the
necessary strings for printing. 

After everything was said and done, I still didn't have enough
space to fit my straightforward output writing code. I was
actually shy by a few bytes. I could have probably just moved some
blocks of code up but found groaning at the prospect of having to
recalculate all the displacements that shifted as a result.

There were a few little pockets of padding that I started leaving
after certain blocks of code to buffer myself from any mistakes. I
figured I could use the hot-patch approach to spread the
instructions out between a few little sections of the file. That
worked, but I found myself not happy with it. I ended up having
`write_output -> write_output2 -> write_output3` all at random
spots in the code. I was tempted to just refactor the whole
program text, linearizing everything. It's probably not as bad as
it sounds since really all the comments should still be mostly
valid so I wouldn't have to hand encode the instructions again,
rather I'd just have to lay things out in an order that I'm happy
with then fill in the bytes and re-calculate all of the
displacements.

The long story short of it is that I abandoned all of this rework
and just slapped another 512 bytes worth of zeros to the end of my
`.text` section and wrote the new routine there:

```machinecode
; write_output: RVA (0x1400)
; 600:48 83 EC 38 (sub rsp, 38h)
; :48 8B 0D ?? ?? ?? ?? (mov rcx, qword ptr [outpath+2]) (4014)
; 			disp: 4014 - 140B = 2C09
; :BA 00 00 00 40 (mov edx, 40000000h)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 83 EC 38 48 8B 0D 09 2C 00 00 BA 00 00 00 40
```

The code to write to the output file is pretty similar to the code
to read the input file. I just needed to change a few arguments to
indicate the intent. Namely, that this should be writable, and
that it should always create and overwrite an existing file with
this name. So it shouldn't matter whether I already have an output
file named "foo.exe", it'll just overwrite it with the new output.
Or if "foo.exe" doesn't already exist, it'll create it. The `edx`
argument I'm setting up here is the constant that indicates write
access is needed.

```machinecode
; 610:41 B8 01 00 00 00 (mov r8d, 01h)
; :45 33 C9 (xor r9d, r9d)
; :C7 44 24 20 02 00 00 00 (mov dword ptr [rsp+20h], 02h)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 41 B8 01 00 00 00 45 33 C9 C7 44 24 20 02 00 00
```

The 3rd arg, `r8d`, is the constant for file shared reads which
allows other processes to read the file while I write it (I
think). To be honest I think I can pass `0` here for both the
input and output file as it seems that exclusively locks the file
while the program has the file open, but I don't see how that's a
problem for my use case. It's easy enough to change once I explore
it further. The fourth argument is just zero for the security
attributes. And after that I'm setting the fifth arg to `02`. Note
that I only care about the least significant 32 bits of that stack
slot. Since the arg is a `DWORD`, the top 32 bits don't matter so
can be left be. The constant `02h` here is what tells it to create
and overwrite existing files at the path. 

```machinecode
; 621:C7 44 24 28 80 00 00 00 (mov dword ptr [rsp+28h], 80h)
; :4C 89 4C 24 30 (mov qword ptr [rsp+30h], r9)
; :FF 15 ?? ?? ?? ?? (call CreateFileA) (2128)
;			disp: 2128 - 1434 = 0CF4
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 C7 44 24 28 80 00 00 00 4C 89 4C 24 30 FF 15
```

The `80h` just means use the normal file attributes. And the last
arg can be null, so I had to zero out that 8 bytes of the stack--
I used `r9` again here since that was just zeroed.

```machinecode
; 634:83 F8 FF (cmp eax, -1)
; :0F 84 ?? ?? ?? (je write_error) (1312)
;			disp: 1312 - 143D = FFFFFED5
; :48 8B C8 (mov rcx, rax)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 F4 0C 00 00 83 F8 FF 0F 84 D5 FE FF FF 48 8B C8
```

Same as before, I check for the invalid handle result and jump to
what I'm calling `write_error` here. The `write_error` code block
actually did fit in a spot of above, unfortunately out of reach
for an 8-bit signed displacement, so I had to use 32-bits. And I'm
reusing the same error case for createfile and write API failures.
Then next bit of code sets up to call `WriteFile` API which I also
added to the `.idata` section, I'm not going to show that here
since it's the same process as all of the other times before.
Similarly, I'm omitting the string data I added for the write
error message. It's all in the full listing shared at the end of
the post, however.

Okay, so I copied the opened handle into `rcx` next up:
```machinecode
; :48 8D 15 ?? ?? ?? ?? (lea rdx, [write_buf]) (100422D)
;			100422D - 1447 = 01002DE6
; 646:48 2B FA (sub rdi, rdx)
; :44 8B C7 (mov r8d, edi)
; :4C 8D 0D ?? ?? ?? ?? (lea r9, [buf_used]) (421E)
;			disp: 421E - 1454 = 2DCA
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 8D 15 E6 2D 00 01 48 2B FA 44 8B C7 4C 8D 0D
```
I loaded the buffer address and set up `r8d` with the size of
bytes written into the buffer. Argh, time for a tangent I think.

#### tan(turtle)
Cheeky, I know. A part of this whole learning journey that I
hadn't anticipated was sort of about de-programming my brain.
Often doing the most straightforward thing might actually be what
you'd call "hacky" or considered a bad practices in programming.
For example, in the above code, I'm relying on the fact that I
know that `rdi` is still pointing to one past the last byte that I
wrote into the output buffer. And I can just subtract the address
of `write_buf` from it to get the length of the bytes written. And
that's not even that bad, there are other things you inevitably
end up doing that are potentially "worse". But these hacks result
in less boilerplate code and may even be faster in some cases. The
challenge is as a codebase grows and time passes, can I remember
the little quirks like "Don't touch `rdi` here" or "this function
clobbers that register" and whatnot. Even though internal to my
own program, I can kinda do whatever I want, I do need to try to
be consistent for future me's sanity!

#### Home Stretch
So yeah, after that bit of pointer math that relies on `rdi` still
being correct (which it is in this case), I'm also re-using the
`buf_used` space from `.bss` to store the `DWORD` since I think
the API expects that to not be null.

```machinecode
; 653:4C 89 7C 24 20 (mov qword ptr [rsp+20h], r15)
; :FF 15 ?? ?? ?? ?? (call WriteFile) (2138)
;			disp: 2138 - 145F = 0CD9
; :85 C0 (test eax, eax)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 CA 2D 00 00 4C 89 7C 24 20 FF 15 D9 0C 00 00 85
```
And then the last arg for `lpOverlapped` is null and I just
reused `r15` for that since I know it's zero and depend on that
fact for the `print` routine already anyways. Then I call the API!
And lastly:
```machinecode
; 661:0F 74 ?? ?? ?? ?? (jz write_error) (1312)
; 			disp: 1312 - 1467 = FFFFFEAD
; :48 83 C4 38 (add rsp, 38h)
; :C3 (ret)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
```
One last error check and then I return. You can see the error
handling code and the other tweaks I had to make to the PE header
and other sections, etc. in the [full listing for day
15](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/refs/heads/main/aomc/day15.hex).

### The Final Test
Now at this point, it seemed like things were working. I passed in
a simple test file that was correctly formatted and saw it
produced output that appeared correct:
```
> trtl tst_pos2.hex foo
> certutil -f -encodehex foo foo.hex
```
I used `certutil` again to convert from binary back to hex. I
don't think I mentioned this usage before, but it'll output
something that looks like a hex dump style format:
```
0000	12 34 56 78 aa bb cc dd  77 88 99                  .4Vx....w..
```

And those bytes match up with what I'd expect from that test file
which looks like this:
```
12 34 56 78
 ;test
 AA BB CC DD ; this should work
 77		88		99;so should that
```
And this is cool because it's even more flexible that what I'd
been using before with `findstr` and `certutil` in that I can have
trailing comments and comments don't have to be at the exact
beginning of the line. Also, if I do make a mistake somewhere, it
should point to it in the error message--`certutil`'s error
messages are vague and don't even say what caused the failure so I
was having to hunt down a bad comment or a `??` placeholder I
forgot to fill in.

But okay, time for the real test. Can I ditch the built-in
commands I was relegated to? This part really made me laugh out
loud with joy! So we have the source for day 15 here in day15.hex.
Here's how I build the executable image:
```
> findstr /v /b /c:";" day15.hex > out.txt &&  certutil -f -decodehex out.txt trtl.exe 
```

That's what I've been doing all along to strip out comments and
convert the hex bytes from ASCII to binary. So logically, the next
step is:
```
> trtl day15.hex trtl.exe
```
So I used the first version of the program to re-build itself from
the same source file! No more `certutil`! Well that function to
print the info for OS errors is nifty and I'll probably still use
that. Oh and I think it'll come in handy to convert from binary
back to ASCII until I write my own thing to do that. But this made
me happy to see this working.

### What's Next
I was thinking about cleaning up the program in the next post, but
it actually isn't that bad right now. I have a bunch of extra
space to start implementing my DSL directives and I think I'll
wait until I have that working to re-organize everything since
relocating code with the new language will be a simple matter of
cut and paste without having to worry about invalidating addresses
and whatnot. But yeah, that's what's next: implementing all of
that. In the next post I'll describe the bare minimum of what I
want to build and hopefully I can squeeze it in by the 25th
