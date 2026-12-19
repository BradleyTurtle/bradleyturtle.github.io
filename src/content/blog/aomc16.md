---
title: 'AoMC x64 Day 16'
description: 'day16'
pubDate: 2026-12-16
tags: ['AoMC', 'coding']
---

### Where I Started 

So now it's time to look back at where I started this series and
then try to summarize my experience. After doing that, I should
have the right framing to justify what I'm planning on doing next.

So at the very beginning I explained how I used the tools built
into Windows 11 to begin defining a program one byte at a time. I
referenced a few resources like the [PE
Format](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#general-concepts)
documentation or the [AMD APM Vol.
3](https://docs.amd.com/v/u/en-US/24594_3.39_APM_Vol3). Things
went pretty well as I had a bit of prep work going into this and
enough familiarity with assembly to know at least where to start
and what to look into when I got stuck. 

Once the basics were covered, I wrote a program that simply
returned a value and then confirmed that value via the shell on
`cmd.exe` with `echo %errorlevel%`. From there, I went into the
process of hand linking `KERNEL32.DLL` and adding function symbols
to the `.idata` table so that I could print to the console. I have
to say it was super satisfying to have a program that I wrote
byte-by-byte that actually printed some output like that. At that
point I laid out my plan to write a program to take the place of
the command line tools I was stringing together to do what I
needed. I called that program `trtl`. Along the way I mentioned my
plans for a lightweight domain specific language. Having done
enough of this prior to this series, and throughout the series
itself, I truly felt the need for some sort of language-like
functionality to make things less of a pain.

So now I have `trtl` that I can use to improve itself. You might
wonder why I bothered writing that if I could just skip straight
to writing the program I need. Well the thing is `trtl` isn't
really orthogonal to what I want to build but rather a stepping
stone. I hesitate to call what I'm planning on building a
language, but I guess that's what it sort of is. But what I'm
planning to build, at least right now, is merely a set of
directives that make writing raw machine code less cumbersome. 

### What's the Point?
So it is kind of silly to write about this and it feels ironic to
say stuff like "make writing raw machine code less cumbersome". I
mean, the solution is pretty much "Well, just don't do that". Why
bother writing raw machine code at all? The obvious answer is to
learn. You can read about this stuff but I truly feel you actually
have to practice it for yourself to gain true understanding. The
other answer is that it's an experiment.

One thought I had was to start from raw machine code then
progressively bootstrap till have have an assembler and then from
there write a language like C or Pascal. Another thought was to
keep the machine code "pure" and try to build around it. By pure I
mean that I would still have to encode instructions and data in
hexadecimal. The experiment is: How far can I take this approach?

### What's the Problem?
After writing `trtl` I think I've identified two types of
problems. The first one is the learning curve. I have to look up
every instruction to get the opcode recipe and then figure out the
correct encoding. I've gotten quicker at this and it's been an
instructive process. It's taught me to realize certain
instructions, that I wouldn't expect only take one or two bytes
and others end up taking several. How much weight to give to
instruction footprint isn't clear--I haven't measured it or gone
too deep down the micro architecture rabbit hole yet. So the first
problem isn't so bad--it's already getting better as I get
experienced. 

The second problem is around making mistakes and correcting them
or making edits to existing code. I've already written about my
woes here a decent amount so hopefully I can distill it more
succinctly this time. To put it simply, moving code around is a
huge pain that has a cascading effect. And that effect only gets
worse as the program gets bigger. One solution is to kind of try
to never go back and change code if you can avoid it, instead
hot-patch it by injecting a jump to a free spot in the image and
write the code you need and either go from there or jump back in
to where you started. I did this a bit in the process of writing
`trtl` and it's a pretty cool trick to be honest. Like, why not do
that? In some ways it's less readable, but dude, it's machine
code. Even if I accept that hot-patching is an inevitability,
the core problem also applies to writing fresh new code. I have to
manually calculate the rip-relative displacements. It's not hard
to do, it's kind of a fun little chore sometimes even, but it
becomes tedious and it's mechanical. The sweater starts to kind of
unravel with this line of thinking, though. I mean I could make
the same argument for instruction encoding too. This is why we
have assemblers. There's no reason you can't do the same thing in
assembly code, especially if you set up your tooling to generate
the raw code listings.

My current thinking is that it will be a balancing act to decide
which problems are worth solving.

### The Solution
I think I'm calling it `tml` which stands for turtle machine
language. The idea is that I want my machine code to feel less
"write only". The end goal is to rewrite `tml` in `tml`. The
source for `tml` picks up right where `trtl` left off and I'll be
using `trtl` to improve itself--it will evolve into `tml`
iteratively.

### Labels
The first feature to bring up are labels. Labels will work a lot
like they do in assembly. Here's the syntax I'm thinking of:
```machinecode
#my_label
```

I was kicking around the idea of keeping it like this:
```machinecode
my_label:
```
But the pound symbol has a few things going for it. First I think
having a prefix makes things a little easier to parse (a tiny, tiny
bit maybe). The second thing is that I plan on keeping the `#`
symbol exclusive to label definitions so searching for all labels
can maybe be easier. I'm also enforcing the syntax so that labels
must exist on their own lines, i.e. no stringing more stuff after
the label definition like you can in assembly. Maybe I'll change
my mind on that, I don't know.

Labels aren't real, they're virtual. By that I mean they don't
generate bytes, they are merely annotations that can be used by
other directives for flow control.

### The Map Directive
So I mentioned there are certain constructs that are "virtual" and
some that are "real". The map directive helps solve the problem of
binary layout and virtual address calculation.

```machinecode
@map 0200 1000
```
This instructs the `tml` parser that what follows begins at the
raw address of `0200h` and the virtual address of `1000h`. I think
these will be up to 32-bit addresses. So this warrants further
explanation. The parser will keep track of two cursors, the real
and virtual cursor. The cursors naturally increment in tandem when
bytes are added--they start at zero and advance from there, never
going back. The map directive can be used to jump them ahead,
essentially coming in handy for defining the beginning of
sections. Say I've inserted `100h` bytes from the beginning of the
file. At this stage, the cursors would both be set to `100h`. Then
if I used the above snippet, the `tml` parser would emit another
`100h` bytes to put the real cursor at `200h` then the virtual
cursor would be advanced to `1000h` and any subsequent directives
that utilize the virtual cursor will use this value. This
directive plays together with the next one I'll describe.

### The rel Directive
The rel directive is what I plan to use to automate the
calculation of relative address displacements. The syntax I'm
thinking of looks like this:
```machinecode
@rel32 my_label
@rel8 my_label
```
So for now I'm thinking a 32-bit and 8-bit displacement should
suffice. The directive takes a label as an argument and produces a
4 or 1 byte signed displacement value based on the label's RVA -
directive's rva + its width (4 or 1 byte). But there's one problem
with this syntax on its own: immediate values come after the
displacement when present. So the `RIP` for the next instruction
wont always occur immediately after the `disp32` or `disp8`. So
I'm thinking this sort of syntax might be useful:
```machinecode
@rel32+1 my_label
@rel32+2 my_label
@rel32+4 my_label
```
so these would add an additional 1, 2, or 4 byte offset to the
calculation to account for an immediate. I thought about it for a
minute and decided these will just be parsed explicitly instead of
writing an expression parser. I'm sure at some point I might write
an expression parser but I don't have a use for it now and it's a
can of worms I don't want to open unless I have a good reason to.

### RVA and File Directives
For some data I need the ability to calculate the RVA of a label.
For instance in a lot of the PE headers, section data and whatnot.
For instance, the section headers have `PointerToRawData` and
`VirtualAddress`, the former taking a file address and the latter
taking an RVA.

```machinecode
@rva32 my_label
@file32 my_label
```

These will emit the 4 byte addresses that the specified label is
located at. `@rva32` uses the virtual address and `@file32` uses
the real address. So far I think I only need 32 bit flavors of
these so I'll stick with that for now.

### Len Directive
```machinecode
@len32 start_label end_label
@len16 start_label end_label
@len8 start_label end_label
```
This one takes two labels and calculates the difference between
them via end - start emits that length. This just uses the virtual 
cursor to perform the calculation--for now that's all I think I
need.

### Virtual and Reserve
This the last thing that I think will be good to have for now:
```machinecode
@virtual 4000
#my_var1
@reserve 04
#my_var2
@reserve 08
```
This sets the virtual cursor to the provided address (`4000`) and
then the `@reserve` directive will add the provided number to the
virtual cursor. In this example, it means `#my_var1` will be at
`4000` and `#my_var2` will be at `4004` and whatever comes after
will begin at `400C`. This will come in handy for referencing
uninitialized memory (`.bss`).

### Real Bytes
So to actually insert bytes:
```machinecode
:00 01 FF 00 @rel32+1 my_label FF
```
So this shows that I'm using the `:` prefix to signal that bytes
follow. Also I'm thinking of allowing the rel directives to exist
in the midst of bytes to allow for easier symbolication later on.
I can group everything on a line after `:` in the event I make a
debugger, I can use that information to logically group things
together. I may allow for other directives to be used in byte
lines too as the need arises.

### Nice to Haves
I think one nice to have would be the anonymous labels (or whatever
they're actually called) like in masm:
```machinecode
#@ ; maybe?
```
So that then gets used like:
```machinecode
@rel32 @f
 
```
or maybe I can even seek to the next, next one for stuff like
this:
```machinecode
@len @f @f+1

#@
:11 22 33
#@
```
So a way to measure the length of something without having to come
up with a name for it. So the `@f` / `@b` could take a `+1` or
maybe a `-1`. But I'm not entirely sure about this. There might be
a better way to solve the problem.

Another thing nice to have that's related is some way of scoping
labels so I don't have to resort to exhaustive prefixing and stuff
for common labels like `#done` and stuff. Not sure what that would
look like. Maybe a special label syntax that has to be balanced
with a start and end marker and then labels defined within it are
referenced via dot notation or something. `scope.label`. I'll come
up with a syntax if I decide I need this.

There's definitely going to be other stuff that I'll add but the
cure stuff that will get me a lot of mileage is what I've already
covered.

### The Plan
My plan is to keep using the work from where the last post left
off. I'll keep the executable from day15 and use it to start
building language features. It already handles comments and bytes,
it just needs a small tweak to handle the new syntax for bytes.

One thing I'll start doing is in the comments writing using this
syntax and the actual bytes below will represent the expected
output. So instead of `?? ?? ?? ??` in my comments, I'll swap in
`@rel32` for instance. And I'll begin with some of the plumbing
work for tracking the cursors and setting up some buffers and
whatnot for tracking the symbols. 

I have some plans for how to go about the parser already, too. I'm
not going to do any sort of multi-pass lexing/parsing/codegen and
whatnot--that's overkill. I'm just going to scan the bytes similar
to how I have been and emit the code into the output buffer as I
scan and parse. And as I parse, I'll build up a table of fixups
that are placeholders that will get resolved once the entire
source has been parsed. This will allow forward references. For
example, if I have a label in `.bss` that I want to reference in
the `.text` section via a `@rel32` and the `.text` comes before
`.bss`, the parser doesn't even know that label exists yet when it
gets to the "forward" reference in the `.text` section, so it'll
essentially note it down, and fill in those bytes with zeros or
something and then once parsing reaches the end of the stream,
I'll have built up a list of all the locations where things need
to be patched and quickly loop over that list and visit each spot
in the code, swapping those bytes with the corrected ones.
