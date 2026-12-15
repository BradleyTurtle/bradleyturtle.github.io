---
title: 'AoMC x64 Day 13'
description: 'day13'
pubDate: 2026-12-13
tags: ['AoMC', 'coding']
---

### Just Checkin' In
This series hasn't been super expository and that's sort of
unfortunate. I think that there's a possibility that my motivation
for doing this and also the approach I'm taking might be lost as a
result. Let me try to summarize my thoughts around these
experiments as they stand.

My main motivation is to learn. And the best way to learn
something is by doing it. Of course I've been using resources to
help guide me, but there's no substitute for actually getting in
there and struggling with something. That should also explain why
some of the code might seem haphazard or not fully thought
through. I'm trying to resist the urge to over-analyze things and
just trying to get something working as quickly and in as little
code as I can. To be honest, that approach has been freeing.

The hypothesis, if you can call it that, is that it may be
possible that with the development of some lightweight
domain-specific language directives (for lack of a better term),
that one can write useful programs directly in machine code. Of
course that is already somewhat contradictory since there's a lot
of possibility that the "lightweight DSL" becomes an assembler and
a linker and maybe a full fledged programming language! And that's
something that's crossed my mind a fair bit. Where do I draw the
line with `trtl`? What are the success and failure criteria for
this experiment? 

To answer when the experiment is done, I think for now it'll be
at the end of this series of which I'm already over half way
through. A thought I've had about `trtl` is that maybe the
directives should be evaluated and expanded at "edit time". That
of course would require deeper editor integration. It's kind of
nebulous right now so let me try to make it concrete and then wrap
this up and get back to writing the improved error messaging. One
idea for `trtl` is to have labels and the ability to specify
relative offsets to them:
```machinecode
; This is a label.
#mylabel
; Bytes are added via the `:` operator
:11 22 33
; Then I can add a relative offset:
:44 55 
@rel32 mylabel
:66
```
This code will result in the following bytes:
```machinecode
11 22 33 44 55 FF FF FF F7 66
```
So the `:` and the `@rel32` actually result in physical bytes
being generated. The label is just a marker of sorts. I'm thinking
that, ideally, constructs that generate bytes would evaluate
immediately and the actual bytes would be displayed with a
symbolic annotation of the construct that generated them. So the
bytes would belong to some construct and their span would be
demarcated to indicate that. That's as far as I've gotten thinking
about that aspect. It'll require deep editor integration in the
form I'm envisioning it in right now.

For now, I think what I'm building is on the path to getting to
something like that. The thing I'll be building for now will be a
program that processes raw source and outputs a binary image. But
the data that's built along the way to do so will maintain all the
same information that would be needed to accomplish something like
what I briefly described above.

So to summarize, I'm not really doing anything groundbreaking. I'm
just a turtle slowly moving along. I'm just following what
interests me. Neither my code nor my prose are super polished. I'm
just trying to share my thoughts and work as simply as possible.
Sure I'll hopefully improve over time, but I'm more interested in
slow, consistent forward momentum. This is juxtaposed in a world
of "Agentic AI". I just want to find excuses to learn new stuff
and to follow my curiosity. Time to get back into it!

### Error Reporting
So previously when I encountered an unexpected character, I was
just calling `ExitProcess` with the number `05h` to indicate the
failure. In my eyes, an ideal error message tells you the file,
line and column where the error occurred. In addition to that, I
want to show the line where the error was encountered and possibly
point to the exact spot. Here's an example from the end result,
when passing in this file:
```
; This test shouldn't work
		x
```
And then the error message when attempting to process it:
```
neg_tst1.hex(2,3): ERROR: Unexpected character!
                x
                ^
```
The first number in the tuple is the line number which is 1-based.
And the column is 3 which might seem odd, but the empty space 
actually contains tabs, not spaces. The offending line is also
displayed with a line beneath it that solely contains a `^` that
points to the unexpected character. 

First I needed to add some more string data:
```machinecode
; 8B7:1C 00 (str len) (RVA 0x30B7)
; ERROR: Unexpected character!\r\n
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 3E 31 30 4D 42 21 00 1E 00 45 52 52 4F 52 3A 20 
 55 6E 65 78 70 65 63 74 65 64 20 63 68 61 72 61 
; 8D7:01 00 (str len) (0x30D7)
; :28 (
; 8DA:01 00 (str len) (0x30DA) 
; :2C ,
; 8DD: 03 00 (str len) (0x30DD)
; :29 3A 20 ): 
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 63 74 65 72 21 0D 0A 01 00 28 01 00 2C 03 00 29
; 8E2: 01 00 (str len) (0x30E2)
; :5E ^
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 3A 20 01 00 5E 00 00 00 00 00 00 00 00 00 00 00
```

And I know this is wasteful to have a 2 byte prefix len for a 1
byte string but I figured it would be better to keep the
printing code consistent. But with 20-20 hindsight I shouldn't
have done it this way but I have to choose my battles in terms of
cognitive bandwidth. Worst case here is that I learn a useful
lesson in what not to do :)

### Printing
So I believe that prior to this the print routine had the check
for `r15b` in order to decide whether to `lea` or `mov` the
contents after the prefix. This allowed me to print the path
arguments since they were "views" into a larger string, i.e. a
length and a start pointer into some buffer. That code all still
makes sense to have. In addition to that, though, I wanted the
ability to just skip the prefix logic entirely and pass the
pointer and size directly. So the following code allows for that.
If I remember correctly, all I really had to do was move the `sub
rsp, 28h` down to the `@@:`. The location of `@@:` here is where
I'll jump to in cases where I provide my own ptr and size:
```machinecode
; print: < RVA (0x1070)
; 270:44 0F B7 01 (movzx r8d, word ptr [rcx])
; :48 8B 51 02 (mov rdx, [rcx+2])
; :45 84 FF (test r15b, r15b)
; :75 ?? (jnz @f)
; :48 8D 51 02 (lea rdx, [rcx+2]) 
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 44 0F B7 01 48 8B 51 02 45 84 FF 75 04 48 8D 51 

; print_raw:
; @@:
; 281:48 83 EC 28 (sub rsp, 28h)
; :48 8B 0D ?? ?? ?? ?? (mov rcx, qword ptr [out_handle])
; :45 33 C9 (xor r9d, r9d)
; :4C 89 4C 24 20 (mov qword ptr [rsp+20h], r9)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 02 48 83 EC 28 48 8B 0D 74 2F 00 00 45 33 C9 4C 

; 294:FF 15 ?? ?? ?? ?? (call qword ptr [WriteConsoleA])
; :48 83 C4 28 (add rsp, 28h)
; :C3 (ret)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 89 4C 24 20 FF 15 7E 10 00 00 48 83 C4 28 C3 00
```

I give this the label of `print_raw` so later on in the code I
have something searchable.

### int to string
So while I'm up here around `print:`, I decided it made sense to
stick a new routine up here in the padding just past the entry
point. I'll still have 25 bytes or so to call another procedure or
two before returning from the entry point. I anticipate one more
procedure call to handle writing out the output file upon success.

But anyways, the routine I needed was for converting from an
unsigned 32 bit integer to a string. I'm using a fixed buffer for
storing the results (in `.bss`). Here's where that is:
```
; 0x4222
; read_buf db 100000h dup(?) 1MB buffer
; 0x104222
; u32tos_buf db 11 dup(?)
; 0x10422D
```
It's after the big input buffer. The general idea is that the
routine takes whatever's in `ecx` and writes into the string
buffer. The algorithm is to use division (for the first time in
this series) to divide `ecx` by 10. The least significant digit is
given by the remainder so I work through the string backwards,
filling in the ones, tens, hundreds and so on, looping until the
division yields a quotient of zero. At the end `rdx` should point
to the beginning of the numeric string and `r8d` should contain
the length. Here's the routine:
```machinecode
; u32tos: (RVA 0x1040)
; 240:8B C1 (mov eax, ecx)
; :4C 8D 0D ?? ?? ?? ?? (lea r9, [itos_buf+11]) (10422D)
; 				disp: 10422D - 1049 = 1031E4
; :4D 8B C1 (mov r8, r9)
; :6A 0A (push 10)
; :41 5A (pop r10)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 8B C1 4C 8D 0D E4 31 10 00 4D 8B C1 6A 0A 41 5A

; @@:
; 250:33 D2 (xor edx, edx)
; :41 F7 F2 (div r10d)
; :80 C2 30 (add dl, 30h)
; :49 FF C9 (dec r9)
; :41 88 11 (mov byte ptr [r9], dl)
; :85 C0 (test eax, eax)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 33 D2 41 F7 F2 80 C2 30 49 FF C9 41 88 11 85 C0

; 260:75 EE (jnz @b)
; :49 8B D1 (mov rdx, r9)
; :4D 2B C1 (sub r8, r9)
; :C3 (ret)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 75 EE 49 8B D1 4D 2B C1 C3 00 00 00 00 00 00 00
```
I used a trick to set `r10` with fewer bytes by pushing an `imm8`
to the stack and then immediately popping it out into `r10`. I
really only needed the bottom 32 bits of `r10` but the
alternative: `mov r10d, imm32` would be 6 bytes: REX.R + BA + four
byte immediate. The `div` instruction expects the dividend in
`eax` and then I'm dividing by `r10d`. The resulting quotient is
placed back in `eax` with the remainder going in `edx`, which I
use `dl` in this case. Adding the remainder to `30h` gives the
correct ASCII code for the digit. Then I move the pointer back to
compute the next place of the number until `eax` is zero: `test
eax, eax`. Then I finish up by swapping the pointer into `rdx` and
taking the difference of end - start into `r8`.

### Char Err
Let me repost the desired output
```
neg_tst1.hex(2,3): ERROR: Unexpected character!
                x
                ^
```
So I needed to print the `inpath` followed by the line number and
column number. Since I don't have a fancy print routine, I need to
print each part of the string separately. That's the first part of
this code, it was tedious but straightforward to write:
```machinecode
; invalid_char_err: (RVA 0x1340)
; 540:48 FF CE (dec rsi)
; :41 FF C7 (inc r15d)
; :48 8D 0D ?? ?? ?? ?? (lea rcx, [inpath]) (4008)
; 			disp: 4008 - 134D = 2CBB
; :E8 ?? ?? ?? ?? (call print) (1070)
; 			disp: 1070 - 1352 = FFFFFD1E 
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 FF CE 41 FF C7 48 8D 0D BB 2C 00 00 E8 1E FD

; 552:41 FF CF (dec r15d)
; :48 8D 0D ?? ?? ?? ?? (lea rcx, [s_lparen]) 30D7
; 			disp: 30D7 - 135C = 1D7B
; :E8 ?? ?? ?? ?? (call print) (1070)
;			disp: 1070 - 1361 = FFFFFD0F
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 FF FF 41 FF CF 48 8D 0D 7B 1D 00 00 E8 0F FD FF

; 561:41 8B CC (mov ecx, r12d)
; :E8 ?? ?? ?? ?? (call u32tos) (1040)
; 			disp: 1040 - 1369 = FFFFFCD7
; :E8 ?? ?? ?? ?? (call print_raw) (1081)
;			disp: 1081 - 136E = FFFFFD13
; :48 8D 0D ?? ?? ?? ?? (lea rcx, [s_comma]) 30DA
; 			disp: 30DA - 1375 = 1D65
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 FF 41 8B CC E8 D7 FC FF FF E8 13 FD FF FF 48 8D

; 575:E8 ?? ?? ?? ?? (call print) (1070)
;			disp: 1070 - 137A = FFFFFCF6
; :8B CE (mov ecx, esi)
; :2B CB (sub ecx, ebx)
; :FF C1 (inc ecx)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 0D 65 1D 00 00 E8 F6 FC FF FF 8B CE 2B CB FF C1

; 580:E8 ?? ?? ?? ?? (call u32tos) (1040)
;			disp: 1040 - 1385 = FFFFFCC0
; :E8 ?? ?? ?? ?? (call print_raw) (1081)
;			disp: 1081 - 138A = FFFFFCF7
; :48 8D 0D ?? ?? ?? ?? (lea rcx, [s_rparen]) (30DD)
;			disp: 30DD - 1391 = 1D4C
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 E8 BB FC FF FF E8 F7 FC FF FF 48 8D 0D 4C 1D 00

; 591:E8 ?? ?? ?? ?? (call print) (1070)
;			disp: 1070 - 1396 = FFFFFCDA
; :48 8D 0D ?? ?? ?? ?? (lea rcx, [s_unexpected_err]) (30B7)
;			disp: 30B7 - 139D = 1D1A
; :E8 ?? ?? ?? ?? (call print) (1070)
;			disp: 1070 - 13A2 = FFFFFCCE
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 E8 DA FC FF FF 48 8D 0D 1A 1D 00 00 E8 CE FC
```

A lot of this code is just setting `rcx` and calling `print` but
one point of interest is in the column calculation. Remember from
last post that `rbx` was set at the beginning of the line and that
`rsi` is what's getting advanced through the file as I parse. So
when I encounter an unexpected char, `rsi` is pointing one past
that invalid char. At the very start though, I `dec rsi` so that
it now points to the exact spot where the unexpected char is. So
with that, I'll just comment the assembly:
```machinecode
; this throws out the top 32 bits which is okay in this case.
; since files are limited to 16MB, that's plenty of range.
; :8B CE (mov ecx, esi)  ; putting it in ecx for u32tos
; :2B CB (sub ecx, ebx) ; subtract the start from the err point
; :FF C1 (inc ecx) ; and then inc to make it one based instead.
```
And for row, recall that I'm keeping track of that in `r12d` and
that's already biased by 1 so no `inc` is needed.


### Turtle Talk
After that wall of text, I figure I should have a little turtle
talk. My process is typically to write it out in assembly first,
then go over it carefully and say out loud what the state of the
program is before and after each instruction. I'll often write
that down just to make sure I don't make any assumptions. In this
example, I was staring at a huge wall of instructions and I knew
it was going to be a pain to encode all of them. But my strategy
is to roll up my sleeves and just start doing it. The nice thing
is that after a certain point, the same instruction may repeat, or
a very similar instruction for that matter, so I can repurpose
one. On top of that I'm starting to remember some of the opcodes
and am getting better at figuring out what that `ModRM` byte
should be. Memorizing the hex to binary and binary to hex
conversions really helps me out a lot. It's still sinking in
though so it's not instant recall. The last part is the part I
think here that I slacked on. That's going back over every
encoding and double checking it. I messed up a few. And it was
painful, I ultimately resorted to using visual studio debugger
`devenv /debugexe trtl.exe` to step through the disassembly. The
disassembly ultimately pointed me to the problem. A messed up
ModRM byte here a bad opcode there. Actually here I think it was
literally those two mistakes. I wasn't super strict about this
being part of the challenge but it feels kinda bad to use Visual
Studio to debug this. I've looked at the various [debugging
functions](https://learn.microsoft.com/en-us/windows/win32/debug/debugging-functions)
for windows and I'd like to eventually implement debugging
capabilities in some form down the line but that's a rabbit
hole I'll avoid for now.

### Pointing Out Errors
So the rest of the code is what prints the offending line and then
points to it with the `^` on the line below. There are obviously
more multiple ways to go about this. But since at this point
I'm about to exit the process once I print the error, I can reuse
the input buffer to offset the `^` character. The reason this is
convenient is because the string up to the offending character may
contain a mix of spaces and tabs, both of which may render as
different widths depending on what's displaying the output. So the
spaces and tabs of the blank space leading up to the `^` should be
in the same sequence as they are in the offending line. So that
just boils down to keeping the tab characters as tab characters
and replacing everything else with space characters and then
inserting a `^` character in place of the offending character.
That's all this code is doing:

```machinecode
; 5A2:48 8B FE (mov rdi, rsi)
; :B0 0A (mov al, 0Ah)
; :49 8B CD (mov rcx, r13)
; :48 2B CE (sub rcx, rsi)
; :F2 AE (repne scasb)
; :48 8B D3 (mov rdx, rbx)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 FF FF 48 8B FE B0 0A 49 8B CD 48 2B CE F2 AE 48
```
The first thing I had to do was get the offending line ready to
print. I calculated the remaining bytes left in the string.
Remember that `r13` was pointing one past the end of the buffer.
So the code scans from the offending character to the end of the
line. `rbx` is the actual pointer that always gets set to the
start of line though...

```machinecode
; 5B2:4C 8B C7 (mov r8, rdi)
; :4C 2B C3 (sub r8, rbx)
; :E8 ?? ?? ?? ?? (call print_raw) (1081)
;			disp: 1081 - 13BD = FFFFFCC4
; :48 8B FB (mov rdi, rbx)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 8B D3 4C 8B C7 4C 2B C3 E8 C4 FC FF FF 48 8B FB
```
And then after the `repne scasb` above, `rdi` is pointing just
past the `0A` (newline) byte so I sub rbx from it into `r8` to get
the length of the line including the newline. So now the
"`print_raw`" is just going to take those two pieces of
information in `rdx` and `r8d` and print the whole offending line
and put the cursor down on the next line. At this point the last
bit is setting up the blank line just so that the `^` lines up
with the offending character. I also reset `rdi` to `rbx` so it's
pointing at the beginning of the line.

```machinecode
; blank: (RVA 0x13C0)
; 5C0:48 3B FE (cmp rdi, rsi)
; :73 ?? (jae blank_done) (13D2)
;			disp: 13D2 - 13C5 = 0D
; :80 3F 09 (cmp byte ptr [rdi], 09h)
; :74 ?? (je @f) (13CD)
;			disp: 13CD - 13CA = 03
; :C6 07 20 (mov byte ptr [rdi], 20h)
; @@: (RVA 0x13CD)
; :48 FF C7 (inc rdi)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 3B FE 73 0D 80 3F 09 74 03 C6 07 20 48 FF C7
```
Like I said before, if the char is a tab (`09h`), I let it be.
Otherwise, I replace the char with a space (`20h`). The loop
continues until `rdi` hits `rsi` meaning everything up to the
offending character has been replaced with a space or it's already
a tab.
```machinecode
; 5D0:EB ?? (jmp blank) (13C0)
;			disp: 13C0 - 13D2 = EE
; blank_done: (RVA 0x13D2)
; :48 8B D3 (mov rdx, rbx)
; :4C 8B C6 (mov r8, rsi)
; :4C 2B C3 (sub r8, rbx)
; :E8 ?? ?? ?? ?? (call print_raw) (1081)
;			disp: 1081 - 13E0 = FFFFFCA1
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 EB EE 48 8B D3 4C 8B C6 4C 2B C3 E8 A1 FC FF FF 
```
Then I calculate the length like before and use `rbx` as the ptr.
Then the `print_raw` will print the spaces up to but not including
the offending char. It's worth mentioning again that I reused
the input buffer since it was no longer needed for parsing.
```machinecode
; 5E0:48 8D 0D ?? ?? ?? ?? (lea rcx, [s_errow]) (30E2)
; 			disp: 30E2 - 13E7 = 1CFB
; :E8 ?? ?? ?? ?? (call print) (1070)
;			disp: 1070 - 13EC = FFFFFC84
; :B9 05 00 00 00 (mov ecx, 5)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 8D 0D FB 1C 00 00 E8 84 FC FF FF B9 05 00 00
```
And the last bit is to just print that little `^` character and
then I'm exiting with code `5` just like before!
```machinecode
; 5F1:FF 15 ?? ?? ?? ?? (call ExitProcess) (2108)
;			disp: 2108 - 13F7 = D11
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 FF 15 11 0D 00 00 00 00 00 00 00 00 00 00 00
```

### Phew
That was quite a lot of code this time around. As always, I'm sure
there are better ways to do this but this is a first pass and I
don't want to over think things or make things harder than they
already are. With every instruction I encode, every relative
displacement I calculate by hand, the need for the `trtl` machine
language directives is really felt strongly. One other thing worth
pointing out is that I located this error condition at the bottom
of the existing raw data of the `.text` section so that hopefully
there's enough padding in the rest of the input handling code for
converting hex ascii to int. Though looking at it now, I'm pretty
convinced I'll have to allocate another 512 bytes into the
section. I have about 105 bytes left there. I think maybe I can
squeeze the hex to int routine in there and code to write into an
output buffer. The code to write out to the output file though
might be what tips it over the edge. We'll see. Anyhow, here's
[the full listing for today](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/refs/heads/main/aomc/day13.hex).
