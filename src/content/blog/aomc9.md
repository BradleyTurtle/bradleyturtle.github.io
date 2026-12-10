---
title: 'AoMC x64 Day 9'
description: 'day9'
pubDate: 2026-12-09
tags: ['AoMC', 'coding']
---

### Reading the Args 
So where I left off last time was the main driver code of the
procedure I'm calling (`parse_cmd`). It's essentially just calling
into the `parse_path` and `store_path` procedures and doing some
error checks to set up the `outpath` and `inpath` memory
locations. As I've immersed myself in machine code and write about
it, a few things are starting to stand out. 

One is that the lack of higher level structure and how it demands
I give things names to things. An obvious choice is to use the
conventions I'm used to from writing assembly. That's also obvious
because that's the way the documentation is structured as well.
But I'm starting to find myself thinking about the components of
an instruction and starting to realize things about the raw
machine code that would be invisible to me unless I looked at the
raw memory dump in a debugger or something. 

The second related thing is how inscrutable these posts might be.
To be honest, these posts are mostly just for me to journal my
experimentation and force myself to be accountable on some level.
But I do find myself thinking about how I would structure a more
comprehensive set of blog posts to explain things. I'm just not
sure it would be worthwhile. I'm not an expert--I'm just a turtle.
I don't write these posts with any pretense or from any sort of
position of authority or delusions of such. Good information is
already out there and I'm using it. It's the Intel and AMD
manuals, [Randall Hyde's
Book](https://nostarch.com/art-64-bit-assembly-volume-1) book on
x64 assembly, tools like [Compiler Explorer](godbolt.org),
and countless blogs by true experts in the field.

Anyways, here's the start of the `parse_path` routine:
```machinecode
; 310:E8 ?? ?? ?? ?? (call store_path)
; :73 ?? (jnc invalid_args)
; :48 83 C4 28 (add rsp, 28h)
; :C3 (ret)
; parse_path: < RVA (0x111C)
; :B0 20 (mov al, 20h)
; :F3 AE (repe scasb)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 E8 27 00 00 00 73 49 48 83 C4 28 C3 B0 20 F3 AE
```
This is the last bit of the root level of the `parse_cmd` function
and the beginning of `parse_path`. The first two instructions skip
past any spaces `20h` in hex by using the `repe scasb` combo.
This will point `rdi` to one character past the last space though.
So with that in mind here's the next row of bytes:
```machinecode
; 320:48 8D 77 FF (lea rsi, [rdi - 1])
; :80 3E 22 (cmp byte ptr [rsi], 22h)
; :75 ?? (jne not_quote)
; :B0 22 (mov al, 22h)
; :48 FF C6 (inc rsi)
; not_quote: < RVA (0x112E)
; :F2 AE (repne scasb)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 8D 77 FF 80 3E 22 75 05 B0 22 48 FF C6 F2 AE
```
So I loaded the address of the first non space char int `rsi` so
that I could compare it with the code for the `"` char which is
`22h`. (I'm going to try to be consistent and use this suffix
notation from now on). I think this is the first `cmp` instruction
I've used in this series. This particular flavor of `cmp` is `CMP
reg/mem8 imm8` with the opcode `80 /7 ib`. So `ModRM` should be
`mod` `00b` for indirect mode, `reg` `111b` from the opcode and
`r/m` `110` to select `rsi` which yields `3Eh`. So the actual idea
of the code though is to check if the first char of the argument.
If it's a quote, the code should scan to the next quote, if not,
it should scan to the next space. That should explain why the
`jne` exists there since `al` was already set to `20h`. One other
thing though is that if it is a quote, I don't want the quote to
actually be in the path, hence the `inc rsi`. Once the setup is
done another `scasb` scans to the proper end token (or the end of
 `cmdline`).

The last bit of `parse_path` and the beginning of `store_path`:
```machinecode
; 330:C6 47 FF 00 (mov byte ptr [rdi-1], 0)
; :48 8D 47 FF (lea rax, [rdi-1])
; :48 2B C6 (sub rax, rsi)
; :C3 (ret)
; store_path: < RVA (0x113C)
; :44 8D 40 FF (lea r8d, [rax-1])
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 C6 47 FF 00 48 8D 47 FF 48 2B C6 C3 44 8D 40 FF
```
One sneaky thing here is that I'm writing a null byte into the
`cmdline` string data at the end of each path. This is so that
later on when I pass the path strings to the Windows file APIs,
they'll be properly null terminated since I don't believe those
APIs take an explicit length for the path arguments. The last part
of this is just using the fact that `rdi` is pointing one past the
end and `rsi` is at the beginning of the path to calculate the
difference in `rax`. So `rsi` is the string pointer and `rax` is
the length.

For `store_path` the first thing I did might seem kind of tricky
or not obvious to some. Since the string length is passed in
`rax`. If the length is zero, subtracting one will cause the
integer to wrap around, flipping on all the bits! So `lea r8d,
[rax-1]` actually subtracts `rax` by 1 and stores the result in
`r8d`. This shifts things so that the empty case is now above the
limit of `511` as well as any possible out of bounds cases. Then
I used that fact here:
```machinecode
; 340:41 81 F8 FF 01 00 00 (cmp r8d, 511)
; :73 ?? (jnc invalid_path)
; :66 89 02 (mov word ptr [rdx], ax)
; :48 89 72 02 (mov qword ptr [rdx + 2], rsi)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 41 81 F8 FF 01 00 00 73 07 66 89 02 48 89 72 02
```
Now `jnc` will jump in cases only where `r8d` >= 511`. So
ultimately if the string is empty or out of bounds, carry flag is
not set and it returns early. Otherwise I'm just setting up the
string view here. Remember that the code outside of this checks
the carry flag and jumps down to the error code if necessary. And
with that, here is that error code I've been referring to:
```machinecode
; invalid_path: < RVA (0x1150)
; 350:C3 (ret)
; :00 (pad)
; too_long: < RVA (0x1152)
; :48 8D 0D ?? ?? ?? ?? (lea rcx, s_too_long)
; :E8 ?? ?? ?? ?? (call print)
; :EB ?? (jmp usage)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 C3 00 48 8D 0D D0 1E 00 00 E8 22 FF FF FF EB 0C

; invalid_args: < RVA (0x1160)
; 360:48 8D 0D ?? ?? ?? ?? (lea rcx, s_invalid_args)
; :E8 ?? ?? ?? ?? (call print)
; usage: < RVA (0x116C)
; :48 8D 0D ?? ?? ?? ?? (lea rcx, s_usage)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 8D 0D E4 1E 00 00 E8 14 FF FF FF 48 8D 0D 8D

; 373:E8 ?? ?? ?? ?? (call print)
; :33 C9 (xor ecx, ecx)
; :FF C1 (inc ecx)
; :FF 15 ?? ?? ?? ?? (call ExitProcess)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 1E 00 00 E8 08 FF FF FF 33 C9 FF C1 FF 15 86 0F
```

That's actually the end of the program text for now. Running the
[full
listing](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/refs/heads/main/aomc/day7.hex)
does seem to work. 

### Foreshadowing
Notice that the example is still called "day7.hex". That's because
I fell way behind and because I hit a few subtle issues that
required me to comb over the code a bunch. I ended up implementing
a lot without writing the next post so I'm kind of stitching things
together after the fact here with these last few posts. In the
next post I'll explain the biggest problem I encountered that will
serve as an even greater justification for writing the tool I'm
planning on writing.
