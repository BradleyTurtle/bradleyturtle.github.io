---
title: 'AoMC x64 Day 3'
description: 'day3'
pubDate: 2026-12-04:00:00:00
tags: ['AoMC', 'coding']
---

### Finally Some Machine Code!

So now that I have the imports from Day 2, I need to simply print
a string to the console (presumably), I can start writing the code
to call some functions, load some data and whatnot. But first,
have a look at this:
```machinecode
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
```

That might look like just a bunch of zeros. And yeah, that's what
it literally is. But I don't know, when I look at this block of
256 bytes, I see possibilities! I get excited! Within this chunk
of data I can input a particular sequence of bits that can
compute so many things!

### Resources For x64 ISA

The same documentation you ultimately end up consulting when
writing x64 assembly also contains information on how the
instructions are encoded. On my x64 journey, I glossed over those
bits as the assembler and linker took care of it for me. There's
the [Intel SDM](https://cdrdv2.intel.com/v1/dl/getContent/671200)
and then there's the [AMD Architecture Programmer's Manual Volume
3: General-Purpose and System
Instructions](https://docs.amd.com/v/u/en-US/24594_3.39_APM_Vol3).
If those links don't work, you may have to search for them. They
are called: "Intel Combined Volume Set of Intel 64 and IA-32
Architectures Software Developer's Manuals" and "AMD Architecture
Programmer's Manual Volume 3: General-Purpose and System
Instructions" respectively!

I started out with the Intel doc since it's just one big PDF and
AMD's docs are scattered. But I've recently taken a look at the
AMD APM Vol. 3 and it seems to be a lot more clearly laid out so I
will be using it more!

### Let's JMP in!

Instead of going over the general instruction encoding format, I'd
like to begin with the actual instructions I need and then work
backwards and explain them.

```machinecode
; 200:48 83 EC 28 (sub rsp, 28h)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 83 EC 28 00 00 00 00 00 00 00 00 00 00 00 00 
```
The very first thing I'm doing here is growing the stack by
subtracting `0x28` from `rsp` which is the stack pointer. As you
may well know, the stack grows in the negative direction in
memory. Before the OS calls the entry point for my program, the
stack pointer is aligned to the next multiple of 16 bytes. But
when it calls the entry point the 8 byte return address is pushed
onto the stack. This is how the CPU knows where to jump back to
when the `ret` instruction is used. It'll blindly just jump to
whatever address is present in the memory pointed to by `rsp`. 

So, why `0x28`? Since I'm about to call some functions, I need
to set up the stack. The [Microsoft x64 Calling
Convention](https://learn.microsoft.com/en-us/cpp/build/x64-calling-convention?view=msvc-170)
specifies that the stack must always be 16 byte aligned. So since
the entry point just got `call`ed, it means the alignment is off by
`0x08` since that return address got pushed. That explains why
there's an `8` on the end of the number. But why the other `0x20`
bytes? 

### Shadow Store & Stack Layout
So the calling convention also dictates that the first four
registers need to have space on the stack reserved as a "shadow
store". This is a spot for the function I'm calling to save those
registers to memory. So there needs to be space for 4, `8` byte
registers and `4 * 8 == 32` which is `0x20` in hex. Hence `0x28`.

### Now The Encoding
So the actual first instruction I need to encode is `sub rsp,
28h`. So the mnemonic is `sub`. This is the instruction to look up
in the documentation. Then the operands are `rsp` and `28h`. The
former is a 64-bit register, the latter is an immediate. An
immediate is just a constant that's encoded into the instruction
itself instead of needing to be read from memory or a register. So
if you look up the `SUB` instruction in the [AMD 
APM](https://docs.amd.com/v/u/en-US/24594_3.39_APM_Vol3),
you'll see a few columns: Mnemonic, Opcode and Description. The
one that maps to what I need has the Mnemonic `SUB reg/mem64,
imm8`. Since I only needed an 8-bit immediate to store the number
`28h` (`h` suffix means hex btw). `reg/mem64` means the first
operand is either a 64-bit register or a 64-bit address to memory.
The corresponding Opcode column lists `83 /5 ib`. So again the
encoded bytes are `43 83 EC 28`. The `83` is the definitely the
opcode number. But first I should explain the `48` at the
beginning of the instruction.

### REX Prefix
The first byte, `48`, is the `REX` prefix byte. This prefix is
used for a few things, but what's relevant now is that it's used
to to address a 64-bit operand. The first nibble (4-bits) is
always `4` or `0100` in binary. Each bit of the second nibble is
used as a flag to toggle various capabilities. The one I used here
is the first bit which indicates I need to address a 64-bit
operand. So `1000` binary is `0x08` hence `0x48` as the first
byte. Without the REX prefix here, the instruction would actually
be: `sub esp, 28h` i.e. the 32-bit variant!

### ModR/M & Opcode Extensions
With that Opcode of `83 /5 ib`, the `/5` is called an opcode
extension. This means you need to put the number `5` in the `reg`
bits of the `ModR/M` byte. The `ModR/M` byte is an optional byte
that indicates some more info about the operands and the
addressing mode.

The byte is broken into 3 segments: [mod|reg|r/m] with mod
receiving 2 bits, and `reg` and `r/m` each receiving 3. The mod
bits indicates the addressing mode. The addressing mode tells the
CPU how it should access the data. Since the instruction needs to
read from `rsp`, a register, it needs to use what is called
register-direct addressing, i.e. just read from the register. The
docs tell me that this mode should use the mod bits `11`. So now
the next 3 bits are the `reg` bits. 
The `/5` from earlier tells me I need to set the `reg` bits to 5
which in binary is `101`. That leaves the last three bits. The
`r/m` bits in this instruction are used to encode the register.
Registers have numbers. The number for `rsp` is `100` in binary. So the mod bits are `11`, the `reg` bits are `101` (`/5`) and
the `r/m` bits are `100` for `rsp`. The whole byte is then:
`1110 1100` which is `EC` in hex.

### One Last Byte
So the last byte is just the literal `imm8` (8-bit immediate) of
`0x28`. In the Opcode recipe given: `83 /5 ib` the `ib` stands for
immediate byte. In this instruction, the immediate follows the
`ModR/M` byte. So that results in the final encoded instruction
of: `48 83 EC 28`.

### One Down, Nine To Go
This is crazy, right? It'll get easier eventually. The next
instruction is:
```machinecode
; 204:B9 F5 FF FF FF (mov ecx, F5 FF FF FF) 
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 83 EC 28 B9 F5 FF FF FF 00 00 00 00 00 00 00 
```
See? This one is way easier, you can almost infer what it is from
the bytes themselves! Just a `B9` followed by the `imm32`. That
constant is `-11` in decimal which is the constant for
`STD_OUTPUT_HANDLE`. This arg is a `DWORD` (32-bit int). On
Windows, the first (32-bit) integer argument to a function is
passed in the `ecx` register. If I look up the `mov` instruction,
I find the mnemonic `MOV reg32, imm32` with the Opcode `B8 +rd
id`. The `+rd` indicates that I need to add the register number to
the base opcode. So `B8 + ??`. The register number for `ecx` is
`001` hence I end up with `B9`. The next 4 bytes are the `imm32`.
Done!

### Calling a Function
So the first function I'm calling is `GetStdHandle` which only
takes that one argument: `-11`. From the `sub` earlier, the stack
is already prepared, now I just need to call the function...
```machinecode
; 209:FF 15 01 11 00 00 (call qword ptr [rip + ????]) 
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 83 EC 28 B9 F5 FF FF FF FF 15 01 11 00 00 00 
```

So the call instruction recipe is: `CALL reg/mem64` and `FF /2`.
So the first `0xFF` byte already makes sense. And there's another
`/digit` which means the same thing as before, `reg` should be set
to `2` which is `010` binary. So what about the mod bits before
it? For this I needed to use what's referred to as RIP-Relative
Addressing. That means I am doing an indirect read based on some
displacement from `RIP`. 

### RIP
`RIP` is the instruction pointer register, but I don't have to
access it directly. The `mod` bits of the `ModR/M` byte are set to
`00` and in conjunction with the `r/m` bits being set to `101`,
this indicates the `RIP + disp32` addressing mode. A `disp32` is
encoded very much like an `imm32` but importantly, it isn't the
same thing--they can co-exist in the same instruction.
Displacements come before any immediate, in fact. In order to
calculate the `disp32`, I need to find the RVA of the next
instruction after the current one. So in this case it's `0x20F`...
or wait... Skrrrr.... No! Remember, when talking about Virtual
Addresses it's always in terms of the virtual address space that
the program gets loaded into. So `0x20F` is the file offset, but I
need to translate that into virtual address space. Remember, the
`.text` section is getting mapped into `0x1000`, so `RIP` for the
next instruction will be `0x100F`! So that's the RVA of `RIP`, now
I need the RVA of the `GetStdHandle` function from the Import
Address Table. Recall that the Import Address Table is where the
loader binds the actual address of the function after loading the
DLL. That RVA happens to be `0x2110`, remember the `.idata`
section starts at `0x2000`. So to calculate the `disp32` one must
subtract the `RIP RVA (0x100F)` from the target `RVA (0x2110)`.
`0x2110 - 0x100F = 0x1101`. Okay so I think I can put it together
now.

### Last Call?
Well there's one more call to actually print to console, but
doesn't require all the explanation. I had the opcode from earlier
of `FF` and then I figured out the `ModR/M` byte needed mod bits:
`00` and `reg` bits given by `/2` so `010` and then the `r/m` bits
would be `101` for RIP-relative addressing mode. So `0001 0101`
which is `15` in hex. Then the `disp32` I just calculated as
`0x1101`. That's a 32 bit number in little endian so the bytes are
twisted up again. The final instruction should now make sense: `FF
15 01 11 00 00`. And remember, `ecx` holds the first and only
argument to the `GetStdHandle` function, [by convention](https://learn.microsoft.com/en-us/cpp/build/x64-calling-convention?view=msvc-170#parameter-passing).

### Constant Data
Normally you'd do something pretty similar to what I did for the
`.idata` section but for read-only initialized data. There you
could throw a bunch of strings or whatever constant data you want
really. There's nothing particularly special about doing that
though. Just like some of the constants can be encoded as
immediate values, you can also sneak data into the `.text`
section. I just have to be careful that control doesn't find it's
way to those bytes as executing them will result in undefined
behavior and almost definitely crash the program. I'm going to
throw the string in the second half of the `.text section`. I'll
be getting rid of this data once I start to implement the parser
in a future post.
```machinecode
; 300:48 65 6C 6C 6F 2C 20 54 75 72 74 6C 65 21 00
; "Hello, Turtle!\0" (RVA 1100) 14 byte string
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 65 6C 6C 6F 2C 20 54 75 72 74 6C 65 21 00 00
```

### Write to Console
It's time to set up to call `WriteConsoleA` which takes 5
arguments. The first argument is the file handle I just got from
`GetStdHandle`. By convention the handle is returned in the `rax`
register (register `000`). The handle is a 64-bit (`QWORD`) value.
So I need to `mov` that value into `rcx`:
```machinecode
; 20F:48 8B C8  (mov rcx, rax) REX.W +8B /r
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 48 83 EC 28 B9 F5 FF FF FF FF 15 01 11 00 00 48
 8B C8 00 00 00 00 00 00 00 00 00 00 00 00 00 00 
```
The instruction starts on the last byte of the `0x200` row with
another `48` which serves the same purpose as the `sub rsp, 28h`
instruction. This is the `REX` with the `W` bit set. 

Actually, I should explain the other fields of the `REX`
prefix. The bits are `WRXB` respectively. Set `W` bit to use
64-bit operand sizes. The `R` bit is set to act as the most
significant bit (MSB) extending the `ModR/M` `reg` bits to 4 bits
so that they can address 16 total registers. The `X` bit is the
(MSB) for the `SIB` byte's `index` field. I haven't needed `SIB`
yet but it allows for scaled index addressing of memory. The last
bit is `B` and it is another MSB extension but for the `r/m` bits
in the `ModR/M` register, SIB `base` bits or the opcode `reg`
field allow the opcode itself to reach 16 possible registers.

The opcode for `MOV reg64 reg/mem64` is `8B`. And so for the
`ModR/M` byte, I just need to use register direct addressing
(`11`) and the `reg64` is `rcx` which is `001` and the
`reg/mem64`, which is a `reg` in this case, is `rax` which has the
register number `0` so the `ModR/M` byte is `1100 1000` which is
`C8`. So that comes out to `48 8B C8`.

The second argument is the pointer to the string data that I just
added in the `.text` section. `rdx` holds the 2nd argument as per
the calling convention.
```machinecode
; 212:48 8D 15 E7 00 00 00 (lea rdx, [rip + E7]) 
; 0x1100 - 0x1019 = E7
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 8B C8 48 8D 15 E7 00 00 00 00 00 00 00 00 00 00  
```
Using `lea` here results in the address at the `disp32` which is
what I need for the second argument. This instruction begins with
another `48` `REX.W` prefix. `8D /r` is the opcode. This means
that the `reg` field of the `ModR/M` byte  should contain the
register number. And I need `RIP` relative addressing again, so
the `mod` bits should be `00` and the `r/m` should be `101`, so I 
ended up with `0001 0101` which is `0x15`. The `rdx` register is
`010` or `2` in decimal. And the `disp32` is derived in the same
way as before, but is a much shorter distance this time, so `E7`
is the difference.

Next I need the size of the string in for the third arg. This is a
`DWORD` and the third arg is stored in `r8`. Looking it up, the
mnemonic to use is `mov reg32, imm32` which has the opcode recipe
of `B8 +rd id` which means add the register number to the `opcode`
and use an immediate `DWORD`. This is the first time accessing the
extended registers. 
```machinecode
; 219:41 B8 0E 00 00 00 (mov r8d, 14)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 8B C8 48 8D 15 E7 00 00 00 41 B8 0E 00 00 00 00
```
 In order to access the separate registers, the `REX.B` prefix is
 needed here. The `B` bit being set in this context extends the
 opcode register. `r8` happens to be register number `000`, or
 specifically `1000` if you count the B bit as the MSB, which is
 how it's documented. So `8B` goes unmodified. So the `REX.B` is
 `0x41` and the `opcode` stays at `0xB8`. The `imm32` is then
 encoded. The final resulting instruction bytes are then: `41 B8
 0E 00 00 00`.

### XOR
The fourth argument can just be null, so I chose to zero it out by
`xor`ing it with itself. The fourth argument is placed in `r9`
which is another extended register. The reason for using `xor`
instead of just `mov`ing an immediate `0` is, for one, it takes
fewer bytes to encode an instruction without an immediate, saving
cache space and whatnot. Another thing is that this is so common
that CPUs almost certainly take advantage of that fact and
optimize around this. So I'll also use the register spelling `r9d`
here since writing to the bottom 32-bits of a register will
already automatically zero the top 32. Usually this trick shaves a
byte off of the encoding but since this is already using the
extended register set, it doesn't. Have a look:
```machinecode
; 21F:45 33 C9 (xor r9d, r9d)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 8B C8 48 8D 15 E7 00 00 00 41 B8 0E 00 00 00 45
 33 C9 00 00 00 00 00 00 00 00 00 00 00 00 00 00 
```
The first byte is the `REX` prefix! Since both operands are the
same and come from the extended register set, I needed to toggle
the `R` and `B` bits. Recall that the `R` bit (`0100`) is used as
the MSB to access the extended registers via the `ModR/M` byte's
`reg` field. The same idea goes for the `B` bit--it extends the
`r/m` field to allow access to the extended registers. So `0100
0101` is `45` in hex. But imagine I used one of the "lower"
general purpose registers. For instance `xor eax, eax` would zero
out `rax` but doesn't require a `REX` byte at all. But if I wanted
to encode `xor rax, rax`, I would need `REX.W` to toggle 64-bit
"wide" registers.

For the Opcode, I found `XOR reg32, reg/mem32` uses `33 /r`. So
`33` is the opcode byte here. Then that leaves the `ModR/M` byte.
The `r9` register in binary is `1001`. Remember that the MSB is
already coming from the `REX` prefix though. So I just used the
bottom 3 bits. And the same register is used for both operands.
Also recall that for register direct addressing, the `mod` bits
are `11`. So putting it together, I should have `11` and then
`001` followed by another `001` for the byte: `1100 1001` for
`0xC9`.

### The Last Boss/Argument?
So if you're keeping track, that's the fourth argument I just
finished up for `r9`. But if you look at the [documentation for
WriteConsole](https://learn.microsoft.com/en-us/windows/console/writeconsole),
you'll see that there's a fifth argument. And as per the calling
convention's rules on [parameter
passing](https://learn.microsoft.com/en-us/cpp/build/x64-calling-convention?view=msvc-170#parameter-passing),
this means it needs to be passed on the stack. But the argument
we're passing is called `lpReserved` in the header and it says
it's supposed to be `NULL`. So that means I need to ensure that
the eight bytes starting at `rsp + 20h` are all zero (`NULL`). The
`+ 20h` because this is the offset from the stack pointer where
the fifth argument should begin. Remember that the calling
convention dictates that there be 8 bytes of space for each of the
first four arguments on the stack, so that space occupies `rsp+0h`
up to `rsp+20h`. Since `r9` is freshly zeroed out and is 64-bits I
can use it to write into `rsp+20h`.
```machinecode
; 222:4C 89 4C 24 20 (mov [rsp+20h], r9)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 8B C8 48 8D 15 E7 00 00 00 41 B8 0E 00 00 00 45
 33 C9 4C 89 4C 24 20 00 00 00 00 00 00 00 00 00 
```
So the first thing is the `REX` prefix. I needed 64-bit registers
this time so the `W` bit needs setting. Then the `R` bit is also
set to allow for reading from `r9` since it's an extended
register. When looking it up I found the Mnemonic/Opcode recipe:
`MOV reg/mem64, reg64` and `89 /r`. So the Opcode is `89`. So far
I've got the first two bytes! `REX.WR = 01001100b = 4Ch` so `4C
89`.

Now onto the `ModR/M` byte. This is a new flavor of instruction.
Since I'm writing to memory with a displacement (`0x20`), this is
where the `SIB` byte comes in. `SIB` stands for Scale Index Base.
It's usage enables what's called register-indirect addressing
modes. The `SIB` byte follows the `ModR/M` byte but recall that
the `ModR/M` byte is responsible for the addressing modes. So
there's a table in both Intel/AMD's docs that breaks it down, but
it took me a while to figure this out. This sort of memory access
in the docs is called "indexed register-indirect" addressing
mode. It means that the memory address is stored in a register and
it uses that register and applies an index to indirectly access
that memory location. 

This is already probably confusing, and there's a bunch of stuff I
could try to explain about this that isn't directly related to
this instruction, so let me re-focus.

I needed to figure out what `mod` bits to set. The `mod` bits I
needed were `01`. This is because I need the indexed
register-indirect addressing mode with an 8-bit displacement. The
8-bit displacement is for the `+20h` part of 
`mov [rsp+20h], r9`. Now the `reg` field I needed was `001`
because again, it's selecting `r9`. That leaves `r/m`. To indicate
that an `SIB` byte follows, you need to use `100` which results in
the final byte of `0100 1100` which is `4C` in hex. Remember these
are the instruction bytes from before: `4C 89 4C 24 20`. Two more
bytes to go...

The `SIB` byte follows the `ModR/M` byte since I set the `r/m`
bits to `100`. The `S` `I` and `B` bits are divvied out just like
`ModR/M` in the `2` `3` and `3` bit pattern respectively. The
first two bits are the "scale" bits. We use these two bits to
select from four scale factors: 1, 2, 4, 8 (decimal). So bits `00`
correspond to a scale factor of 1. That's what I needed here. The
"index" field indicates a register number to use for indexing.
Since I'm not actually using this, the table in the documentation
specifies that bits `100` map to "(none)" meaning the index is
effectively treated as `0`. Then lastly the "base" bits are to
select the register that contains the address that should be
indirectly accessed. In this case, it's `RSP` whose number is
`100` (binary). So putting it together, the `SIB` byte consists of
`00` `100` and `100` so `0010 0100` which is `24` in hex. And then
lastly comes the `disp8`. I've already been referring to it as
`20h` which (remember `h` means hex) is exactly what it's encoded
as. Finally `4C 89 4C 24 20` makes some sort of sense.

### Still Scratching Head
So I found it tricky to get my head around the `SIB` usage until
later on when I started accessing data in large arrays using an
index register like you would in a `for` loop. The thing that's
particularly confusing here, that I realize at the time of
writing, is that I had to use `SIB` but not for the index or scale
but to just indirectly access `RSP` only to tag on a `disp8` at
the end. In theory, I could have put the number `20h` into another
register then referred to it in the index field and that would
have worked too. But that would actually result in more
instruction bytes overall.

### Let's Finally Print Something
So all that's left are a few more instructions that should already
be familiar territory. First, it's time to encode the call to
`WriteConsoleA`:
```machinecode
; 227:FF 15 EB 10 00 00 (call qword ptr [rip + 10EB]) 
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 33 C9 4C 89 4C 24 20 FF 15 EB 10 00 00 00 00 00
```
Just like before the first two bytes are the `call` opcode and the
`ModR/M` byte for `RIP`-relative addressing with a `disp32`. The
`disp32` in the last byte is calculated by finding the RVA of the
`WriteConsoleA` function in the IAT which is `0x2118` and the RVA
of the next instruction which is `0x102D` therefore `0x2118 -
0x102D = 0x10EB` is the `disp32` handling endian-ness
appropriately.

Then, before returning, the stack needs to be restored so that
`rsp` is back where it started--at the return address. So very
similar to the `sub` instruction, I added the following:
```machinecode
; 22D:48 83 C4 28 (add rsp, 28h)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 33 C9 4C 89 4C 24 20 FF 15 EB 10 00 00 48 83 C4
 28 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00
```
So at this point hopefully the `REX` prefix is more
straightforward to reason about. The byte `48` just tells the CPU
that it should use the 64-bit registers. (`REX.W`) Then the base
opcode is actually the same between `sub` and `add`--the opcode
extension is the part that changes. The recipe here is actually:
`ADD reg64, imm8 -> 83 /0 ib`. Remember, the `/digit` means the
opcode extension should be placed in the `reg` field of the
`ModR/M` byte. So `/0` just means leave it zeroed. So `48 83` and
the `ModR/M` byte: `11` (register direct) and `000` (`/0`) and
lastly the `r/m` bits: `100` since it needs to access `rsp`. So
putting those together: `1100 0100` which is `C4` hex. Then the
last byte is the `imm8` of `28` hex. And now the stack is ready
for returning.

The final byte is `C3` for `ret`. Here it is:
```machinecode
; 231:C3 (ret)
;+0 +1 +2 +3 +4 +5 +6 +7 +8 +9 +A +B +C +D +E +F
 28 C3 00 00 00 00 00 00 00 00 00 00 00 00 00 00
```

### There's Technically a Bug
Earlier I said that `r9` could be `0` aka `NULL` for the fourth
pointer argument to `WriteConsoleA`. The documentation doesn't
actually say that's okay, though. I found that setting this to
`NULL` works fine. So in the spirit of Works On My Machine
Oriented Programming, I'm going to leave it `NULL` for now. I also
tried leaving the stack space un-initialized as well and that
works. I think even in cases where that memory contains garbage,
it was fine. Of course the stack starts out pretty clean on entry
so that area of memory is probably zeroed out anyways.
Regardless, there I did choose to initialize the stack slot for
that arg since it gave me the opportunity to explain indexed
register-indirect addressing. This all may sound pedantic and
rambly, but these are the sort of bugs that even with
sophisticated tooling can be super annoying to figure out unless
you can reason about the code from first principles.

Here's the [full listing for day
3](https://raw.githubusercontent.com/BradleyTurtle/MachineCodeSamples/refs/heads/main/aomc/day3.hex).
Processing this into the final `exe` and running it results in:
```
C:\dev\MachineCodeSamples\aomc>day3.exe
Hello, Turtle!
```
