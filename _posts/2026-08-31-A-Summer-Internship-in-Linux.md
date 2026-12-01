---
layout: article
title: "A Summer Internship in Linux: Building a LAN Arcade"
description: "Nine weeks of teaching my fourteen-year-old brother Linux, from a first Minecraft server on Fedora to an old-school LAN arcade on Proxmox."
tags: linux fedora proxmox homelab game-servers networking
categories: engineering
---

When school let out in 2026, I volunteered to look after my fourteen-year-old brother for the summer. Around his age, back in 2003, my childhood friend Ivo and I were figuring out how to get games running on the machines we had. I wanted my brother to have some of that experience, with the tools available now.

The real goal was to introduce him to **Linux**. I had a list of things I wanted him to learn, but a blank terminal and twenty commands to copy would have made it feel like another school assignment. We started with a better test: could he join a Minecraft server he had set up himself?

---

## Week 1: Fedora and a Reason to Open the Terminal

We installed Fedora, got oriented in the filesystem, and used the package manager to install what we needed. We then set up both sides of Minecraft: the game client and the dedicated server.

The game gave every dry part of the exercise a reason to exist. Which directory were we in? Where did the server keep its files? What did it need before it could start? Getting into the world from the client told us more than seeing the server process in a list.

We did the basics without ChatGPT, Gemini, or another assistant. Later I let him try one. Some answers sounded convincing and still sent him in the wrong direction. By then he had enough context to check a suggestion against what was actually installed and what the machine was telling him.

---

## Week 2: Edit a File, Reload the Page

Next we configured **Apache** and pointed a **Samba** share at the web server's document root. That let us edit the site from another machine and see the result in a browser. We started with plain HTML and added CSS once there was something to style.

It was a small site, but it made the distinction between two services concrete. Samba gave us a way to edit the file over the network. Apache served that same file to the browser. The browser didn't need to know how the file got there.

---

## Week 3: Four VMs and Two Dedicated Servers

We installed **Proxmox** on bare metal and created four experimental VMs with graphical desktops: two Windows guests and two Linux guests. One Windows VM hosted **Half-Life Deathmatch**. The Linux guests were for **Quake III Arena** and **Minecraft**. I no longer remember what I had planned for the fourth VM, which says something about how well we documented the first pass.

![Proxmox summary showing the four experimental virtual machines](/assets/img/posts/summer-internship/public/first-proxmox-instance.png)
**Figure 1.** The first Proxmox installation, with two Linux guests and two Windows guests.

Starting a dedicated server and joining it were separate tests. In Half-Life and Quake III, we could see the client in a real match, not just a server window claiming it had started.

![Half-Life Deathmatch scoreboard during a dedicated server test](/assets/img/posts/summer-internship/public/first-proxmox-hlded.png)
**Figure 2.** A match on the Windows Half-Life dedicated server.

![Quake III Arena match alongside the ioquake3 server console](/assets/img/posts/summer-internship/public/first-proxmox-q3ded.png)
**Figure 3.** The Quake III client next to the Linux dedicated server log.

---

## Week 4: Hello Again, Firewall and SELinux

The **MaNGOS** World of Warcraft server was a bigger exercise. Getting one process to start was no longer enough. We had to understand which services depended on one another, how they were configured, and which values lived in SQL tables rather than configuration files.

`localhost` also stopped being an abstract term. It was useful for services talking on the same VM, but it meant something different to a game client on another machine. We had to distinguish local connections, LAN addresses, and addresses that could eventually work from outside the house.

The last time I had set up MaNGOS was during *The Burning Crusade* era. Some of the instructions we found were about as current as my memory of the setup. The useful part was in the gaps: read what the services reported, check the firewall and SELinux, and work out which assumptions in the guide no longer held.

![World of Warcraft running beside output from the MaNGOS server](/assets/img/posts/summer-internship/public/first-proxmox-wow-mangos.png)
**Figure 4.** In the world at last, with the server still printing diagnostics beside the client.

---

## Weeks 5-9: Rebuild It for a LAN Party

We scrapped the first Proxmox setup and started over. This time we had a scenario: a winter LAN party for **10-15 friends and family**, with enough variety that we could change games without rebuilding the host between rounds.

Our shortlist included *Aliens versus Predator 2* and *Aliens vs. Predator* (2010), the *Duke Nukem Forever 2001 Restoration Project* and the 2011 release, *Half-Life* and *Half-Life 2*, *Unreal Tournament* (1999), *Jedi Outcast*, *Jedi Academy*, *Minecraft*, *Urban Terror 4*, and *World of Warcraft: Classic* and *The Burning Crusade*. That was the planning list, not a claim that every title was ready for guests.

We used a spreadsheet to map each game's OS, CPU, memory, storage, and network requirements to a VM. For the shooters, the baseline was a recognizable **Aknavj Arcade** server name, up to 16 players, 20-minute rounds, no frag limit, and no friendly fire or bots where those settings applied. We kept each game's map rotation and message of the day in its own configuration.

![Proxmox guest list after the arcade rebuild](/assets/img/posts/summer-internship/public/second-proxmox.png)
**Figure 5.** The second Proxmox setup, with guests assigned to specific arcade services.

The spreadsheet described what we wanted. It couldn't rebuild a VM. We turned the useful parts of our shell history into separate setup, run, and update scripts, with game-specific settings kept apart from the scripts. We also configured startup rules so the servers wouldn't depend on someone leaving a console window open.

The work lives on the [gssh branches](https://github.com/aknavj/gssh/branches), not on `main`. The [Half-Life branch](https://github.com/aknavj/gssh/tree/hl1) is one example of that layout in practice. I used AI to help put together the [Arcade dashboard](https://github.com/aknavj/gssh/tree/www), which was meant to answer the questions the spreadsheet didn't answer for a guest: *Is the server reachable? Which client do I need? How do I join?*

---

## What Was Ready, and What Wasn't

By the end of the summer, we had working game servers on the LAN, SMB shares for moving configuration files, and startup rules. We limited firewall access to the ports the services needed, disabled direct root SSH login on the guests, and kept SSH administration on the local network with password login disabled.

We did **not** make the Arcade publicly reachable. Public DNS and forwarding of game ports were still on the list, the per-game connection guide was only partly written, and we hadn't tested the full setup with friends and family. Two people joining from inside the house was a good test. It wasn't the same as a LAN party.

I wanted my brother to leave the summer knowing more than a handful of commands. By the time we rebuilt Proxmox, we were asking different questions: what does this server depend on, how do we know it works, and could we put it back together if the machine died? We still owe ourselves that LAN party. But I'd take those questions over a perfectly memorized list of Linux commands.
