---
title: 'AoMC x64 Day 6'
description: 'day5'
pubDate: 2026-12-06
tags: ['AoMC', 'coding']
---

### Command Line Args

I first needed to grab another import from `KERNEL32.DLL` for the
`GetCommandLineA` function:
```machinecode
; 64D:04 02 (Hint)
; :47 65 74 43 6F 6D 6D 61 6E 64 4C 69 6E 65 41 (GetCommandLineA)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 57 72 69 74 65 43 6F 6E 73 6F 6C 65 41 04 02 47
 65 74 43 6F 6D 6D 61 6E 64 4C 69 6E 65 41 00 00
```
The first thing I added was the Hint and String. Then I updated
the ILT:
```machinecode
; 440: 4D 22 00 00 00 00 00 00 (RVA of GetCommandLineA) (0x224D)
; 448: 00 00 00 00 00 00 00 00 (terminator) 
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 4D 22 00 00 00 00 00 00 00 00 00 00 00 00 00 00
; Padding for future function imports 
```

And then lastly, I threw in the same address into the IAT Thunk
for later replacement by the loader. Also, I note the RVA here for
later reference:
```machinecode
; 520:4D 22 00 00 00 00 00 00 (GetCommandLineA Thunk) 
; RVA (0x2120)
; 528:00 00 00 00 00 00 00 00 (terminator) (IAT)
 4D 22 00 00 00 00 00 00 00 00 00 00 00 00 00 00
; 530:<Padding for future Thunks>
```
And I left a little bug in there that I encountered. When I
re-generated the exe and ran it, I got no output in the console.
The errorlevel variable was set to `-1073741511`. Turns out
`certutil` has a nifty `-error` flag you can use to pass the
signed integer into or the corresponding hex value:
```
echo %errorlevel%
-1073741511

C:\dev\MachineCodeSamples\aomc>certutil -error -1073741511
0xc0000139 (NT: 0xc0000139 STATUS_ENTRYPOINT_NOT_FOUND) -- 3221225785 (-1
073741511)
Error message text: {Entry Point Not Found}
The procedure entry point %hs could not be located in the dynamic link li
brary %hs.
CertUtil: -error command completed successfully.
```
And based on the info there and the fact that all I did was tweak
the imports, I knew where to look. I double checked the RVAs and
made sure I didn't mess up the addresses by adding some offset
somewhere that shifted things down. Then I found it in the
Hint/Name Table. I forgot to null terminate the name of the
function... Doh! Or to be more specific, I clobbered the null
terminator of the name before the one I added. So I fixed it:
```machinecode
; 640:57 72 69 74 65 43 6F 6E 73 6F 6C 65 41 00 (WriteConsoleA\0)
; 64E:04 02 (Hint) <<< (THIS WAS 64D WHICH WAS WRONG!)
; :47 65 74 43 6F 6D 6D 61 6E 64 4C 69 6E 65 41 (GetCommandLineA)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 57 72 69 74 65 43 6F 6E 73 6F 6C 65 41 00 04 02 
 47 65 74 43 6F 6D 6D 61 6E 64 4C 69 6E 65 41 00
```
And then I went and updated the reference to this address from
`0x224D` to `0x224E` since it shifted down by 1 byte to make room
for the null terminator. That change was made in the ILT and the
IAT. After that change, the program does what it's supposed to
again and now I have a new function I can call.

### Before I Continue 
It's worth mentioning again that it's not a good idea to do this.
I mean, there are so many "dangerous" issues that I'm sure I have
already and will invariably introduce. Right now my philosophy is
"Works on My Machine Oriented Programming". What I'm building is
tooling that is only intended for my own personal use. To me,
that's a freeing feeling. I do acknowledge that I'll be cutting
corners. For one I'm using the `ANSI` versions of a few functions
now when I should be using the `UTF-16` (wide char) version. When
it comes to manipulating raw memory, one should always be careful.
The goal is to get something working and use that thing to build a
better thing that can then be used to develop something that could
eventually be made to more easily avoid issues like integer and
buffer overflows, memory access issues, null pointer reads and
other issues without compromising the integrity of the experiment.

I say this because I'm about to start parsing input, reading
and writing files, etc. and that's an area where if this were a
production application, I would need to take a great deal more
care. And this very fact kind of exposes why writing programs in
raw machine code is problematic. If everything is so laborious to
do, then you will inevitably cut corners to just get the job done!

### Parsing the Command Line
With that out of the way, it's time to parse the command line
arguments. I'm going to add a procedure I'll dub, `parse_cmd`.
This procedure should call `GetCommandLineA`, skip over the
executable path which is the first argument, then handle each
argument. One thing is that it's possible for the paths to be
quoted or just space separated. I'm going to put this right after
the print procedure:
```machinecode
; parse_cmd: < RVA (0x10A6)
; 2A6: 48 83 EC 28 		(sub rsp, 28h)
; :FF 15 70 10 00 00	(call qword ptr [rip+01070h])
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 48 83 C4 28 C3 48 83 EC 28 FF 15 70 10 00 00 
```
Just the same stack setup for shadow store + alignment and here
I'm immediately calling the `GetCommandLineA` function. The
function takes no arguments and returns a pointer to the command
line string. Now, to test things out before diving into parsing
the string, I opted to just print the entire command line (up to
255 chars). To do this I had to first figure out how long it was.
The string is a null terminated string so I had to scan to the
null char with the limit of `0FFh`. I accomplished this using the
string instruction `scasb`:
```machinecode
; 2B0:48 8B F8 (mov rdi, rax) str to rdi
; :48 8B F0 (mov rsi, rax) str to rsi
; :33 C0 (xor eax, eax) zero eax to find null byte
; :33 C9 (xor ecx, ecx) clear out counter
; :FE C5 (inc ch) set the 9th bit to get 0100h
; :F2 AE (repne scasb) scan till 0 byte or max
; :B0 FF (mov al, 0FFh) 
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 8B F8 48 8B F0 33 C0 33 C9 FE C5 F2 AE B0 FF
```
So a there's new instruction: `repne scasb`. This instruction will
compare the string pointed to at `rdi` with the byte in `al` and
if not equal, will increment `rdi`, decrement `rcx` until either
`rcx` is zero or the byte pointed to at `rdi` equals the value
in `al`. So before I do that, I have to set up the necessary
registers and also store a copy of the base pointer for later
copying. That's why I did `mov rdi, rax` and `mov rsi, rax`. I
then zeroed out `eax` and put `FF` in `ecx` as the max size.
Once the setup is done, the `repne` prefix `F2` plus the
opcode `AE` is the "operand-less" variant of the instruction.

Another thing to point out is that instead of using `mov ecx,
0100h` which would require 5 bytes, I used `xor ecx, ecx` and `inc
ch` so the 9th bit gets set which gives me `0x100`. I don't recall
if I've shown `inc` yet either. The instruction mnemonic I want
here is `inc reg/mem8` which is opcode `FE /0`. Another new
concept here is addressing the high 8-bits of a GP register. When
the operand is `reg/mem8`, the ModR/M byte using mod bits `11` can
access `ah` with `r/m` bits `100`, `ch` by `101`, `dh` by `110`
and `bh` by `111`. So for `ch` I used mod `11`, reg `000` given by
`/0` in the opcode and then bits `101` for `ch`. So `1100 0101`
which is `C5` in hex. Hence `FE C5` is `inc ch`.

So now the `rcx` register should have been decremented by the
number of characters in the string so I used this to calculate the
length:
```machinecode
; 2C4:2B C1 (sub eax, ecx) get str len
; store len byte at bss buf
; :88 05 ?? ?? ?? ?? (mov byte ptr [rip+????], al) 
; :8B C8 (mov ecx, eax) len in ecx to copy
; :48 8D 3D ?? ?? ?? ?? (lea rdi, [rip+????+1]) get addr of buf
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 2B C1 88 05 40 1F 00 00 8B C8 48 8D 3D 38 1F 00
```
Here I store the length in the first byte. The `disp32` is to the
`.bss` section just past the place where the standard output
handle is stored: RVA `0x3008`. Then I'm loading the address of
the next byte into the `rdi` register which is setting things up
for the next bit of code that copies the string data into `.bss`:
```machinecode
; 2D5:F3 A4 (rep movsb) copy str to buf
; :48 8D 0D ?? ?? ?? ?? (lea rcx, [rip+????]) get addr of cmd str
; :E8 ?? ?? ?? ?? (call ????) call print
; 2E3:48 83 C4 28 (add rsp, 28h) restore stack
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 F3 A4 48 8D 0D 2E 1F 00 00 E8 A1 FF FF FF 48
```
`rep movsb` will copy `rcx` bytes from `rsi` to `rdi`. This is why
I stored the start address of the result from `GetCommandLineA` in
`rsi`. So the instruction will copy, byte-by-byte the byte pointed
to by `rsi` into the location at `rdi` and then increment each
pointer and decrement `rcx`. The encoding for the `rep` prefix is
`F3` and `movsb` is `A4`. After that I reload the address of the
string, starting at the length prefix, into `rcx` and call the
same `print` procedure from earlier. Note that the `disp32` bytes
now have a bunch of `FF` bytes. This is because it's a negative
displacement in two's compliment. This is because the `print`
procedure is located "above" the call site.

The last line for the rest of the `add rsp, 28h` and the `ret`:
```machinecode
; :2F3: C3 (ret) return
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 83 C4 28 C3 00 00 00 00 00 00 00 00 00 00 00 00
```

### Summarizing
So I got through and learned a few key things here. First was
adding a new import symbol lead me down the path of discovering
how to interpret the error codes that get returned when the loader
bails or the program hits an exception. There's a PDF of a
bunch of the [error
codes](https://learn.microsoft.com/en-us/openspecs/windows_protocols/ms-erref/1bc92ddf-b79e-413c-bbaa-99a5281a6c90).
There's a feature: `certutil -error "xxx"` where you can look up
some info on a code. I also found out I can use `echo %=ExitCode%`
to get the hex value for a program result versus the signed 32 bit
result via `%errorlevel%`. The next big thing was starting to use
the string instructions. These might not be the fastest way to
process strings, but they are certainly convenient!

In the next post, I'll begin actually trying to parse the args out
of the command line string into separate path strings that I can
then use to read and write files down the line.

Here is the [full
listing](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/refs/heads/main/aomc/day6.hex)
