---
title: 'AoMC x64 Day 10'
description: 'day10'
pubDate: 2026-12-10
tags: ['AoMC', 'coding']
---

### Lessons Learned
So in the last post I alluded to the fact that I made some
mistakes in implementing the command parsing. I mean there's also
the fact that the parsing isn't air tight and any bugs that may be
there, but that's not what I was talking about. The issue I faced
in a painful way was having to shift a bunch of code that was
tightly packed, invalidating all of my addresses. 

What I forgot was that I needed a `66` prefix on the `stosw`
instruction. From a pure opcode standpoint, `stosw` and `stosd`
are the same. The `w` suffix just implies that you should use the
aforementioned prefix. I had just finished calculating all of the
dozens of displacements and now I had to go find each one and
shift them accordingly. One annoying thing is that the direction
or whether the target address was in a different section changes
whether I need to add, subtract or do nothing.

I got so focused on whether the program was correct in terms of
the assembly and thought any mistake I'd likely make in encoding
would be that I used the wrong byte or miscalculated a `ModRM` or
something like that, not that I was missing an entire prefix or an
instruction or something. The biggest rule I violated was not
incrementally testing things--I bottled too many changes up before
testing things. 

### Improving My System
The thing is, what I'm aiming to develop will alleviate the need
to manually calculate displacements and address related things.
The idea is that I almost never have to worry about the position
of the instructions in the binary. But before I have that program,
I've thought of a few things I could have done to avoid or
mitigate the pain of little mistakes like this. First let me
illustrate the problem:

```machinecode
; 2D4:8B C1 (mov eax, ecx)
; :66 AB (stosw)
; :FF C1 (inc ecx)
; :F3 A4 (rep movsb)
; :48 8D 3D ?? ?? ?? ?? (lea rdi, qword ptr [cmdline+2])
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 2F 00 00 8B C1 66 AB FF C1 F3 A4 48 8D 3D 3B

; 2E3:0F B7 0D ?? ?? ?? ?? (movzx ecx, word ptr [cmdline])
; :FF C1 (inc ecx)
; :E8 ?? ?? ?? ?? (call parse_path) ; eat exe path
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 2F 00 00 0F B7 0D 32 2F 00 00 FF C1 E8 2B 00 00
```
Now let's assume that right after the `stosw` bytes, I inserted
two bytes, for instance `90 90`. Now the displacements to
`cmdline` have to change because the position of the `RIP` for
those instructions moved relative to the target which remained
fixed since it's in the `.bss` section. But the `disp32` to
`parse_path` shouldn't need to change since presumably it was also
shifted down by the same amount (2 bytes). But displacements to
targets that exist above insertion will have to be updated.

One way, for this program in particular, would be to just store
some of the addresses to these data members in dedicated registers
so that I don't have to look them up by displacement. I think this
is a good idea in general, but I'm not sure it's the best solution
since I may need those registers for other reasons down the line
or I may end up with too many data members to even make that
approach viable.

Another thing that went through my mind was that I ought to be
keeping a spreadsheet of these targets and destinations and I can
keep track of them with a simple formula and if something changes
I can just recalculate via the spreadsheet then plug in the new
numbers. The downside of that is now I have to use spreadsheet
software and at that point I might as well write the whole program
in a spreadsheet which might be neat but isn't what I want to do
at this point. The other problem is that it might end up being
more trouble than its worth. I'd have to manually enter a bunch of
information into the spreadsheet and ensure it remains in sync
with the program and then still go through and painstakingly
locate and replace the displacements with the adjusted values.

One option would be to hot patch. I'd take an existing
instruction, ideally that's 5 bytes or so and replace that with a
`jmp` to an unused location in the `.text` section and then
make sure the correct instructions are executed and then jump back
to the appropriate point. I think of this sort of like splicing
tape or film. It's definitely not as optimal as straight ahead
code that's fairly linear but that's not even a concern at this
point. In fact, here's what it would look like for the code in
question:
(I've removed the 66 prefix)
```machinecode
; 2D4:8B C1 (mov eax, ecx)
; :xx AB (stosw)
; :FF C1 (inc ecx)
; :F3 A4 (rep movsb)
; :48 8D 3D ?? ?? ?? ?? (lea rdi, qword ptr [cmdline+2])
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 2F 00 00 8B C1 AB FF C1 F3 A4 48 8D 3D 3B 2F 

; 2E3:0F B7 0D ?? ?? ?? ?? (movzx ecx, word ptr [cmdline])
; :FF C1 (inc ecx)
; :E8 ?? ?? ?? ?? (call parse_path) ; eat exe path
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 0F B7 0D 32 2F 00 00 FF C1 E8 2B 00 00 00
```

The above code is reflective of what I had. Now this is the hot
patched version:

```machinecode
; 2D4:8B C1 (mov eax, ecx)
; :xx AB (stosw)
; :FF C1 (inc ecx)
; :F3 A4 (rep movsb)
; :48 8D 3D ?? ?? ?? ?? (lea rdi, qword ptr [cmdline+2])
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
;                  E9 ?? ?? ?? ?? << This is the patch point.
 48 2F 00 00 8B C1 AB FF C1 F3 A4 48 8D 3D 3B 2F 

; 2E3:0F B7 0D ?? ?? ?? ?? (movzx ecx, word ptr [cmdline])
; :FF C1 (inc ecx)
; :E8 ?? ?? ?? ?? (call parse_path) ; eat exe path
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 00 00 0F B7 0D 32 2F 00 00 FF C1 E8 2B 00 00 00

; This would be some area of free space...
; ???:66 AB (stosw)
; :FF C1 (inc ecx)
; :F3 A4 (rep movsb)
; :E9 ?? ?? ?? ?? (jmp back to ddress after patch)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 66 AB FF C1 F3 A4 E9 ?? ?? ?? ?? 00 00 00 00 00
```

So the patch point clobbers a few instructions--those have to get
added in addition to the fixed up `stosw` with prefix. So the idea
here is that:
1. Identify the point of the mistake.
2. Replace it with a `jmp` to a free address with space to hold the
   patch.
3. Write the corrected code at the new location and any
   instructions that got clobbered by the `jmp`.
4. `jmp` back to the address just after the patch point.

This solution doesn't avoid the mistake or make it easy to correct
it properly, but it's a convenient workaround. I think in this
particular situation where I'm just on the way to building better
tools that can avoid this sort of sloppy mistake entirely, this
approach might be justified. A big problem is that if this is
always my solution to this problem, the program can quickly become
a mess to follow and there might be a lot of wasted space due to
patches.

### My Strat Going Forward
I think it'll be a bit of each. 
#### Better Notes 
I'm already trying to leave the
displacement calculation til the end. I'm also noting where each
one is and started writing down the `rip` address along with the
`????` when I have an instruction with a displacement. In addition
to that I might start adding the target RVA in situ as well. I
won't go to the lengths of using a spreadsheet since I'd like to
keep everything in the file itself and not have things scattered
about multiple files and relying on separate software.
### Use More Regs 
I think I can just start using more registers to store data
members that are used more than once. I'll try to be mindful of
the fact that I can use SIB addressing to get even more mileage
out of this approach. In general this is good for more than just
avoiding the hassle of fixing these issues.
#### Hot Patch If I Gotta
If I still find myself in a pickle, I can resort to this hot patch
solution as a last resort. This is definitely something I
shouldn't need to resort to after the `trtl` directives get
implemented!

### Up Next
In the next post I'll be bringing in some new symbols for file i/o
and reading in the input file into a buffer for processing!
