# Wave-AVI Guardian AI (WaveGuard)

Local-first monitoring, documentation, troubleshooting, and AI-assisted support for luxury yacht and high-end residential AV / IT systems.

WaveGuard runs entirely on the host network — discovery, lighting control, SNMP polling and the full UI work without internet access. It connects to a [Base44](https://base44.app) backend when one is configured, otherwise it talks to the bundled Node mock server.

---

## Install on the vessel (Debian mini PC)

```bash
sudo apt update && sudo apt install -y git
sudo git clone https://github.com/adriankobsin/waveguard.git /opt/waveguard
sudo /opt/waveguard/deploy/install.sh
```

The installer sets up Node.js, the network tools (nmap, arp-scan, tshark, lldpd, mtr, iperf3…), a hardened `waveguard` systemd service on port 80, nightly backups and one-click updates from the web UI. Full guide, including moving data from the old version: **[docs/install-debian.md](docs/install-debian.md)**.

---

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Getting Started](#getting-started)
- [Access from every VLAN](#access-from-every-vlan)
- [Lights and Shades](#lights-and-shades)
- [Cisco Switches](#cisco-switches)
- [Network & SNMP](#network--snmp)
- [Vessel Spreadsheet Import](#vessel-spreadsheet-import)
- [Diagnoses](#diagnoses)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Scripts](#scripts)
- [Development Notes](#development-notes)
- [License](#license)

---

## Features

| Module | What it does |
|---|---|
| **Monitoring** | Uptime checks (ping, TCP port, HTTP keyword, DNS, TLS expiry) for every device, 24h/7d/30d uptime and response-time history, maintenance mode, alert history |
| **Alerts** | Email (SMTP), Telegram, ntfy push, Slack / Teams / Discord / signed webhooks — with severity filters, recovery notices and repeat reminders |
| **Network Tools** | Ping, traceroute, MTR, DNS, port check (AV/control ports), nmap scans, ARP scan with manufacturer lookup, LLDP, interfaces, mDNS/Bonjour, Wake-on-LAN, iperf3, TLS check, Dante/AES67 PTP clock + SAP stream listener |
| **Config backups** | Nightly `show running-config` from every Cisco switch, change alerts and line-by-line diffs |
| **Security** | Per-person accounts with roles (admin / technician / crew / viewer), hashed passwords, HttpOnly sessions, login rate-limiting, device passwords encrypted at rest |
| **Dashboard** | Real-time status overview with customisable widgets — device health, alerts, **WAN status (live public IP, gateway latency, speed test)**, **Lutron processor + lights**, **Cisco switch fleet**, network stats |
| **Topology** | Filterable equipment list with per-device scan/edit, path tracing, groups, CSV import. Full SNMP scan only on **Refresh** |
| **Topology — Deck / Rack / AV / Control** | GA drawings with placed devices and layers, rack elevation designer, AV signal flow, control-path diagrams |
| **Core Network (SNMP)** | Live switch port status, connected device detection, cable fault hints, VLAN / PoE / speed display, **WAN management**, and **Cisco Switches** (Catalyst 1300 / CBS350 over SSH + SNMP) |
| **Discovery** | Subnet scans (ping / ARP / full / SNMP), **browsable scan history sidebar**, auto-classify discovered devices, register to inventory |
| **Diagnoses** | Aggregated diagnostic findings from every subsystem — network, SNMP, WAN, lighting (processor offline, zone rejected, zone unreachable). Severity-coded with acknowledgement |
| **Maintenance** | Scheduled task management with priority levels, status tracking, due-date alerts |
| **Equipment** | Equipment database with grid / list views, vessel spreadsheet import (Albatros-style multi-sheet `.xlsx`), bulk edit / delete |
| **Cables** | Full lifecycle tracking of physical cables — bulk select, bulk edit / delete, CSV / Excel import |
| **Accounts & Passwords** | Administrators only: Wi-Fi passwords, device logins and online accounts. Passwords are encrypted on disk, shown one at a time, and every view, copy and change is logged |
| **Documents** | Technical document management and search |
| **AI Assistant** | LLM-powered chat for AV / IT troubleshooting, document search, and system queries |
| **Lights and Shades** | Multi-system lighting platform (Lutron, KNX, DALI, DMX) — per-zone control, shades / curtains, scenes, area control with floor map, persistent event log |
| **Automation** | Rule engine for event-triggered and scheduled actions with execution logs |
| **Reports** | Generated reports with PDF download, lighting integration report parser, load schedule CSV import |
| **Help** | In-app product manual |
| **Settings** | Discovery defaults, SNMP credentials, lighting connection, user / role management |

The Diagnoses badge in the sidebar shows a live count of unresolved findings across every subsystem.

---

## Tech Stack

- **Framework:** React 18 + Vite 6
- **UI:** Tailwind CSS 3, Radix UI primitives, Framer Motion, Lucide icons
- **Data:** TanStack React Query, SheetJS (`xlsx`), jsPDF, html2canvas, PDF.js
- **Network scanner:** Node.js — ping, ARP, port probe, SNMPv2c
- **Lighting integrations:** Lutron Telnet + LEAP, KNXnet/IP, DALI-IP, DMX Art-Net / sACN
- **Backend:** Base44 platform (production) or local Node mock server (development)

---

## Getting Started

### Prerequisites

- Node.js >= 18
- npm >= 9
- (Optional) A Lutron / KNX / DALI / DMX processor on the LAN for live control. Without one, the bundled mock engines drive the UI.

### Install

```bash
git clone https://github.com/adriankobsin/waveguard.git
cd waveguard
npm install
```

The root `postinstall` script also installs dependencies for `mock-server/` and `scanner/` (including the `ssh2` package required for Cisco SSH).

Or install manually:

```bash
cd mock-server && npm install && cd ..
cd scanner && npm install && cd ..
```

### Run locally for development

Starts the mock API + scanner (port **3002**) and Vite (port **5173**) together:

```bash
npm run dev:all
```

Open <http://localhost:5173>. On first start the server prints a one-time `admin` password in the terminal (also saved to `mock-server/data/initial-admin-password.txt`); set `WAVEGUARD_ADMIN_PASSWORD` to choose it yourself. The first run prompts you to choose **Live** or **Demo** mode. Demo mode loads a curated yacht with Lutron zones, scenes and keypads so the platform looks populated without any LAN access.

Or run in two terminals:

```bash
# Terminal 1 — mock API + live LAN scanner
npm run mock

# Terminal 2 — frontend
npm run dev
```

### Mock vs live network scanning

The mock server runs **live** scans on the host machine by default (ping / ARP / SNMP against your LAN). For a fully offline / demo session:

```powershell
# PowerShell
$env:WAVEGUARD_USE_MOCK_SCAN="true"; npm run mock
```

```bash
# bash
WAVEGUARD_USE_MOCK_SCAN=true npm run mock
```

### Connect to a real Base44 backend

Create `.env.local`:

```env
VITE_BASE44_APP_ID=your_app_id
VITE_BASE44_APP_BASE_URL=https://your-app.base44.app
```

Then `npm run dev`. The app connects straight to the live Base44 backend — no mock server needed.

---

## Access from every VLAN

The API and the web UI listen on **all IPv4 interfaces** (`0.0.0.0`). A browser on any ship VLAN can open WaveGuard when the core switch routes that VLAN to the server. WaveGuard does not allow or deny clients based on which VLAN they come from.

On the server:

```bash
npm run dev:all
```

Startup prints one URL per interface, for example `http://192.168.10.20:5173`. Use the address that the other VLANs can route to. The UI is port **5173**; the API is port **3002** on the same host (the UI proxies `/api` and `/chat`, so clients only need **5173**).

Confirm from another VLAN:

```bash
curl http://<server-ip>:3002/api/apps/mock-app/lan
```

The JSON lists every address this host is using.

### What the network must allow

1. Inter-VLAN routing from each client VLAN to the WaveGuard server IP.
2. Return traffic back to those VLANs.
3. TCP **5173** (web UI) permitted from those VLANs to the server. TCP **3002** only if a client talks to the API directly.

Example on a Cisco core (server `192.168.10.20` on VLAN 10, clients on VLAN 20 and 30):

```text
ip access-list extended WAVEGUARD-IN
 permit tcp 192.168.20.0 0.0.0.255 host 192.168.10.20 eq 5173
 permit tcp 192.168.30.0 0.0.0.255 host 192.168.10.20 eq 5173
 permit tcp 192.168.10.0 0.0.0.255 host 192.168.10.20 eq 5173
```

Apply that toward the server, and make sure each VLAN has a route to `192.168.10.20`. If the server itself should sit on more than one VLAN, add a subinterface or access port per VLAN; each new address shows up in the startup banner and in `/api/apps/mock-app/lan`.

Login redirects accept any private address (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), so signing in from another VLAN returns you to that VLAN’s URL.

---

## Lights and Shades

WaveGuard's `Lights and Shades` module supports four lighting system types through a common adapter interface:

| System | Protocol(s) | Live Client | Mock Engine |
|---|---|---|---|
| **Lutron** | Telnet (port 23), LEAP (port 8081, TLS pairing 8083) | Telnet TCP + LEAP TLS (typed CreateRequests, subscription stream, certificate pairing) | Full in-memory zone / scene / button state |
| **KNX** | KNXnet/IP tunnelling (UDP 3671) | UDP KNX client | In-memory group-address state |
| **DALI** | DALI-IP bridge (TCP 5582) | TCP DALI client | In-memory ballast state |
| **DMX** | Art-Net (UDP 6454), sACN (UDP 5568) | UDP Art-Net / sACN client | In-memory channel state |

### Page layout

The Lights and Shades page has four tabs:

| Tab | Purpose |
|---|---|
| **Lights** | Floor → Area → Zone tree, filtered to dimmer / switched / light zones. Per-zone slider + on/off toggle. Edit pencil renames or re-addresses the zone. **Drag floors** by the grip handle (⋮⋮) to reorder — order is saved separately for Lights and Shades. |
| **Shades** | Same tree filtered to shade / blind / blackout / curtain zones. Open / Close / Stop buttons instead of sliders. Floors can be reordered independently of the Lights tab. |
| **Area Control** | Floor switcher with a map view (clickable zone pins → inline control popover) and a list view. The "Recent activity" event log lives in the left rail. |
| **Scenes** | User-authored Lutron scenes — Area Scene (`area_id` + scene number), LEAP href, or Phantom Keypad Button. Run / Delete actions. Scenes persist across sessions. |

Sidebar entry: **Lights and Shades** (label renamed from the old "Lighting").

### Importing data

1. Click **Import report** in the Lights and Shades header.
2. Pick the **Integration Report PDF** exported from Lutron Designer (zones, areas, scenes, keypads).
3. Optionally pick the **Load Schedule CSV** (panel assignments, load types, wattages).
4. Both files are parsed and merged into a single lighting house, persisted under `lighting-house` in SystemSettings with a localStorage mirror.

The platform's path-aware classifier recognises a wide vocabulary of window treatments — **shade, blind, blackout, curtain, drape, drapery, sheer, voile, roller, zebra, silhouette, honeycomb, cellular, shutter, roman, venetian, panel track** — even when the leaf zone name is just a number (`…\Curtains\1`). The next house load re-classifies legacy `load`-tagged zones automatically, so you don't have to re-import.

### Editing zones

Every zone row carries a pencil icon (Lights / Shades tabs, Area Control list, Area Control map popover). Clicking it opens **Edit zone** with two fields:

- **Name** — free-text label.
- **Integration address** — accepts `/zone/<n>` or a bare `<n>`. The platform canonicalises and validates the format and refuses an address that already belongs to another zone.

Saving re-points every command and event for that row at the new address, migrates the per-zone live state to the new bucket so the slider doesn't reset, and logs an `edit` event to the lighting event log.

### Lutron LEAP nuances handled for you

- **Smooth slider** — `SmoothLevelSlider` throttles commands to ~8/sec with a leading + trailing edge debounce and a final commit on pointer release. The visual never flickers during a drag (350 ms debounce on the busy indicator).
- **Type-aware commands** — the LEAP client probes `/zone/<n>` for `ControlType` and picks `GoToDimmedLevel`, `GoToShadeLevel`, `GoToTiltLevel`, `GoToShadeAndTiltLevel`, `GoToSwitchedLevel`, or `OpenCloseStop Raise/Lower/Stop` accordingly, with Caséta `GoToLevel` as a last-ditch fallback.
- **OpenCloseStop fallback** — when the processor rejects a level command with `not supported for the specified ZoneType` on a shade-family hint, both the client API and the LEAP client transparently retry as `raiseLowerStop`, then remember the discovery (in `localStorage` + the LEAP client's `_kindByZone` cache) so future clicks skip straight to Raise / Lower.
- **Subscriptions** — incoming `zoneLevel` events stream into the UI over Server-Sent Events; the slider keeps local state during an active drag so processor echoes don't fight the user.

### Scenes

The Scenes tab supports three kinds:

| Kind | Required fields | What gets sent |
|---|---|---|
| **Area scene** | `area_id`, scene number 1-16 (or 0 for Off) | `#AREA,<id>,6,<n>` on Telnet / `ActivateScene` on LEAP |
| **LEAP href** | `/area/<id>/scene/<n>` | Direct CreateRequest |
| **Phantom keypad button** | `/device/<id>`, component number | `PressAndRelease` on the keypad button |

### Event log and diagnoses

Every command (success or failure) is appended to a ring buffer (`lighting-event-log` in SystemSettings) and surfaced in the Area Control "Recent activity" panel. The event log feeds three lighting-specific diagnoses:

- `lighting-processor-offline` (critical) — configured processor not responding.
- `lighting-zone-rejected-<href>` (warning) — single zone command rejected.
- `lighting-zone-unreachable-<href>` (critical) — three or more consecutive failures on the same zone within five minutes.

These show on the Diagnoses page and add to the sidebar badge count.

### Live processor connection

Configure the processor under the **key icon** in the Lights and Shades header, or via **Settings → Lighting**. Connection testing probes the relevant ports and provides specific recommendations (e.g. "switch from Telnet to LEAP", "verify multicast on the KNX subnet").

For Lutron HomeWorks QSX / RA3 the platform handles the full TLS pairing flow (port 8083), stores the issued certificate under `mock-server/lutron-certs/`, and reuses it for every subsequent connection.

---

## Cisco Switches

Cisco Catalyst 1300 / CBS350-family switches are managed from **Core Network → Cisco Switches** (not a separate sidebar entry). The module combines **SSH** (rich CLI data) and **SNMP** (live counter polling). The C1300 has no on-switch REST API; SSH + SNMP is the documented, stable surface and covers every data point exposed in the UI.

### Dashboard widget

Add the **Cisco switches** widget on the Dashboard (or **Settings → Dashboard widgets**) for a live online/offline summary and per-switch status. Links straight to **Core Network → Cisco Switches**.

### What you get

| Tab | Source | Data |
|---|---|---|
| **Overview** | SSH `show version` / `show system` / `show inventory` + SNMP `sysName` / `sysDescr` / `sysUpTime` | Model, serial, MAC, firmware, uptime, PoE budget + KPI tiles |
| **Interfaces** | SSH `show interfaces status` / `description` / `vlan` / `show power inline` + IF-MIB + POWER-ETHERNET-MIB | Per-port status, speed, duplex, VLAN, alias, PoE wattage |
| **Connected devices** | SSH `show mac address-table` / `show lldp neighbors detail` / `show cdp neighbors detail` + BRIDGE-MIB + LLDP-MIB | Per-port MAC table + LLDP / CDP neighbors, cross-referenced against Equipment |
| **Activity** | Ring buffer | Every command, port flap, connection test and SSE event |

### Workflow

1. **Core Network** → **Cisco Switches** tab → **Add switch** (top-right).
2. Enter host IP, expand **Advanced settings** and fill SSH credentials (username / password / port / optional `enable` password) plus SNMP credentials (v2c community or SNMPv3 USM, port 161 default).
3. **Test connection** → SSH + SNMP are probed; the chip turns green with the model and firmware when both respond.
4. **Save** → the switch joins the left rail **and** is auto-registered into **Core Network → Fleet** with `integrationVendor: cisco` and `pollMethod: cisco_ssh`.

The legacy URL `/cisco-switches` redirects to `/snmp?tab=cisco`.

### Persistence and security

- Configured switches live under SystemSettings key `network-cisco-switches`, mirrored in `localStorage` (`waveguard:network:cisco-switches`).
- Connection events (200-entry ring buffer) live under `network-cisco-event-log`.
- SSH/SNMP credentials are kept inside the switch record and encrypted at rest (AES-256-GCM) in the WaveGuard data file; only signed-in users can read them.

### Live updates

The mock / production server exposes:

- `POST /functions/ciscoCommand` — ops: `testSwitch`, `getSystem`, `getInterfaces`, `getMacTable`, `getNeighbors`, `pollAll`, `setPortEnabled`.
- `GET /functions/ciscoEvents` (SSE) — initial `snapshot`, then `portChange` / `error` events on a 30 s cadence while the page is open.

A per-host singleton orchestrator (`scanner/integrations/cisco/ciscoSwitchClient.js`) keeps one SSH session + SNMP poller per `host:sshPort:username`, mirroring the Lutron `getLeapClient(conn)` pattern. A background fleet poll runs every 60 s on the mock server.

### Diagnoses

The `Diagnoses` page surfaces three Cisco-specific findings:

- `cisco-switch-offline-<host>` — switch failed both SSH and SNMP probes.
- `cisco-switch-auth-failed-<host>` — credentials rejected on the last test / poll.
- `cisco-port-flapping-<host>-<ifIndex>` — same port toggled up/down 3+ times in five minutes.

### Demo mode

Without a physical switch on the LAN, the platform serves a fully-populated `C1300-48FP-4G` from `scanner/integrations/cisco/ciscoMockEngine.js` (server) and `src/lib/integrations/cisco/ciscoDemoSnapshot.js` (client-side, for full offline demo). All four tabs render realistic data without any network access.

---

## Network & SNMP

| Action | What runs |
|---|---|
| Open **Topology** | Loads equipment from inventory (cached for the session while you navigate). **No SNMP scan.** |
| **Refresh** | Full `snmpTopologyScan` across configured subnets |
| **Scan** on a device row or detail panel | Single-IP `networkScan` only; results saved to Equipment |
| **Edit device** | Saved permanently to Equipment (survives refresh and navigation) |
| Inventory / spreadsheet import | Merges equipment into topology without rescanning |

Configure default subnets and SNMP credentials under **Settings → Discovery**.

The **Core Network (SNMP)** page renders a live port map for every managed switch in inventory — port up/down, speed, VLAN, PoE power, link partner MAC + IP. Tabs include **Overview**, **Fleet**, **Cisco Switches**, **WAN Management**, **Alerts**, and **Settings**. The grid is built from periodic IF-MIB polls and a Bridge-MIB FDB pull; cable-fault hints come from comparing planned cables in the Cable Register to the live connected-port reality.

### WAN Management (Peplink Router Integration)

WaveGuard connects to **Peplink** routers via the on-device REST API (port 443) for live WAN monitoring:

| Feature | Description |
|---|---|
| **Live WAN status** | Real-time connection state, IP, gateway, DNS for every WAN link |
| **Public IP detection** | Fetched from `api.ipify.org` — handles CGNAT / LTE private IPs |
| **Gateway latency** | ICMP ping to the active WAN gateway (5s timeout), displayed on dashboard |
| **Cellular info** | IMEI, ICCID, IMSI, EID extracted from cellular modem connections |
| **Device info** | Serial number, MAC addresses, model, hostname, firmware version |
| **Speed test** | Simulated (Peplink `/api/cmd.speedtest` unsupported on current firmware) |
| **Background polling** | Auto-polls every 30s (adjustable per-profile) — no manual refresh needed |

**Setup:**
1. Register the Peplink in **Discovery** or add it manually in **Topology → Add equipment** (IP: LAN address).
2. Go to **Core Network → Fleet → Edit** on the Peplink equipment, set `Integration Vendor` to **Peplink**.
3. Go to **Credentials Vault** and add browser-login credentials (username `admin`).
4. The **WAN Management** tab shows live WAN links. The dashboard **WAN Connection** and **WAN Latency** widgets populate automatically.

**Architecture:** Uses an adapter pattern (`baseAdapter.js` → `peplinkRouter.js`) for portability to other router vendors (MikroTik, Juniper, etc.). Authentication supports session login (cookie) and OAuth2 client credentials.

### Dashboard widgets

| Widget | Shows |
|---|---|
| **Lutron lights** | Processor connection status (connected / offline / mock) and light loads on vs total |
| **Cisco switches** | Online/offline count and per-switch reachability |
| **Network** | Equipment health + SNMP fleet summary |
| **WAN / internet** | Live WAN throughput, public IP, ISP, gateway latency, speed test button |

Add or rearrange widgets from **Settings → Dashboard widgets** or the Dashboard edit mode.

---

## Vessel Spreadsheet Import

**Equipment → Import spreadsheet** accepts multi-sheet `.xlsx` workbooks (e.g. Albatros vessel network spreadsheets):

- Device List, Patch Panels, switch sheets, appliances, IP Scheme, racks
- Merge or replace existing equipment and cables
- Credentials columns are stripped at parse time before anything is persisted

---

## Diagnoses

The Diagnoses page aggregates findings from every subsystem and exposes:

- Severity-graded list (critical / warning / info)
- Per-finding acknowledgement with timestamp and operator
- Filtering by source (lighting, SNMP, network, WAN…)
- Live updates via the lighting / WAN / processor event listeners — no reload required

See [`docs/diagnostics.md`](docs/diagnostics.md) for the per-system probe matrix and recommendations.

---

## Architecture

### Front-end ↔ back-end routing

```
┌──────────────────┐     ┌──────────────────────┐
│   React Frontend │────▶│  Base44 SDK Client   │
│   (Vite + Tailwind) │  │  @base44/sdk         │
└──────────────────┘     └──────────┬───────────┘
                                    │
                    ┌───────────────┴───────────────┐
                    │    HTTP (dev: Vite proxy /api) │
                    └───────────────┬───────────────┘
                                    │
            ┌───────────────────────┴───────────────────────┐
            │                                               │
┌───────────┴────────────┐          ┌───────────────────────┴────┐
│  Base44 Backend        │          │  Local Mock Server         │
│  (production)          │          │  mock-server/server.js     │
│                        │          │  Port 3002                 │
└────────────────────────┘          │         │                  │
                                    │         ▼                  │
                                    │  scanner/ (ping/arp/snmp)  │
                                    │  scanner/integrations/     │
                                    │    ├─ lutron/lutronClient  │
                                    │    ├─ lutron/leapClient    │
                                    │    ├─ knx/knxClient        │
                                    │    ├─ dali/daliClient      │
                                    │    ├─ dmx/dmxClient        │
                                    │    ├─ peplinkPoll          │
                                    │    ├─ wanSpeedTest         │
                                    │    └─ cisco/               │
                                    │         ciscoSwitchClient  │
                                    └────────────────────────────┘
```

On `localhost`, API calls route to the mock server unless `VITE_BASE44_APP_BASE_URL` is set. In production (Base44 deploy), the live backend is used directly.

### Lighting flow

```
┌──────────────────────┐
│  React Lighting UI   │
│  (zone controls,     │
│   shade Open/Close,  │
│   scenes, event log) │
└──────────┬───────────┘
           │
┌──────────▼───────────┐     ┌────────────────────────────┐
│  lightingApi.js      │────▶│ Client-side OpenCloseStop  │
│  (HTTP + SSE)        │     │ fallback + ocs-zones cache │
└──────────┬───────────┘     └────────────────────────────┘
           │ HTTP /api/lutronCommand + /api/lutronEvents (SSE)
┌──────────▼───────────┐
│  Mock Server         │
│  (server.js)         │
│  ┌─ Lutron engine    │
│  ├─ KNX engine       │
│  ├─ DALI engine      │
│  └─ DMX engine       │
│  ┌─ Lutron client ──►│  TCP Telnet / TLS LEAP
│  ├─ KNX client ────► │  UDP KNXnet/IP
│  ├─ DALI client ───► │  TCP DALI-IP
│  └─ DMX client ───►  │  UDP Art-Net / sACN
└──────────────────────┘
```

Each system type follows the `lightingSystemTemplate.js` interface. Adapters are registered in `lightingRegistry.js` and can run in **mock mode** (in-memory engine for offline / demo) or **live mode** (connects to a real controller via its native protocol).

---

## Project Structure

```
src/
├── api/                    # SDK client, equipment API, vessel import API, lighting API
├── components/
│   ├── ui/                 # Radix UI primitives
│   ├── dashboard/
│   ├── discovery/          # Network discovery UI
│   ├── topology/           # Network list, deck map, racks, signal flows
│   ├── inventory/          # Vessel spreadsheet import modal
│   ├── lighting/           # Zone controls, edit modal, smooth slider, event log,
│   │                       # scenes panel, system status, schedule table, ...
│   ├── shared/             # Bulk action bar, bulk edit modal
│   ├── snmp/
│   └── automation/
├── contexts/               # PlatformMode, SystemData (incl. lighting diagnoses)
├── hooks/                  # useBulkSelection, useRackLayout, ...
├── lib/
│   ├── integrations/       # Lighting system adapters (lutron, knx, dali, dmx),
│   │                       # lighting registry, system template, peplink adapter
│   ├── lighting/           # Settings + storage, integration report parser,
│   │                       # load schedule CSV parser, PDF text extractor,
│   │                       # hierarchy builder, event log, diagnoses
│   ├── spreadsheet/        # Vessel .xlsx parse, normalize, commit
│   ├── topology/           # Sync, persist, session cache
│   ├── discoveryApi.js
│   └── discoveryRegistration.js
└── pages/                  # LightingPage, ScenesPage, settings, dashboard, ...

scanner/                    # LAN discovery (ping, ARP, ports, SNMP, topology graph)
scanner/integrations/
├── lutron/lutronClient.js  # Live Lutron Telnet client
├── lutron/leapClient.js    # Live Lutron LEAP client (TLS, typed CreateRequests,
│                           # ControlType probe, OpenCloseStop fallback)
├── knx/knxClient.js
├── dali/daliClient.js
├── dmx/dmxClient.js
├── routers/
│   ├── baseAdapter.js      # Abstract adapter interface (retry, error classification)
│   ├── transport.js        # Centralised fetch with timeout
│   ├── index.js            # Adapter registry + vendor detection
│   └── peplinkRouter.js    # Peplink REST API adapter (session/OAuth2, WAN, cellular)
├── peplinkPoll.js
├── wanSpeedTest.js
└── cisco/                  # Catalyst 1300 / CBS350 — SSH (`ssh2`) + SNMP
    ├── ciscoSshClient.js   # show-* command runner + parsers
    ├── ciscoSnmpPoller.js  # IF-MIB / BRIDGE-MIB / LLDP-MIB walks
    ├── ciscoSwitchClient.js # per-host singleton orchestrator
    ├── probeCiscoPorts.js  # 22 / 161 / 443 TCP probes
    └── ciscoMockEngine.js  # in-memory C1300-48FP-4G for demo mode

mock-server/                # Express mock API + entity store + lighting mock engines
base44/functions/           # Serverless function entry points (production)
docs/                       # Markdown docs (reports, diagnostics)
```

---

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Vite dev server (proxies `/api` to mock server) |
| `npm run mock` | Start mock API + LAN scanner on port 3002 |
| `npm run dev:all` | Start mock server and Vite together with coloured concurrent output |
| `npm run build` | Production build |
| `npm run preview` | Preview production build |
| `npm run lint` | Run ESLint |
| `npm run lint:fix` | Auto-fix lint issues |
| `npm run typecheck` | TypeScript check (uses `jsconfig.json`) |

Root `npm install` runs a `postinstall` hook that installs `mock-server/` and `scanner/` dependencies automatically.

---

## Development Notes

- **Equipment** is the source of truth for device metadata (name, IP, notes, location). Topology scans merge into this store on refresh; edits and per-device scans write back immediately.
- **Session cache** (`src/lib/topology/topologySessionCache.js`) keeps the topology view when switching sidebar routes — no rescan on return.
- **Lighting house** (parsed integration report + load schedule) lives under the `lighting-house` SystemSettings key, mirrored in `localStorage` (`waveguard:lighting:house`). It is auto-re-classified on every load, so the latest classifier improvements apply to legacy data without re-import.
- **Per-zone live state** is kept separately under `lighting-zone-state`; the edit modal migrates state between buckets when an address changes so the slider doesn't reset.
- **OpenCloseStop discovery cache** (`waveguard:lighting:ocs-zones` in `localStorage`) lets the client API skip the level → Raise/Lower retry storm for known motorised blinds and curtains.
- **Lighting event log** is a 200-entry ring buffer (`lighting-event-log`) feeding the Area Control "Recent activity" panel and the lighting diagnoses generator.
- **Mock server** entity data is in-memory; restart clears anything not persisted through the Base44-style API surface.
- **TLS pairing certificates** for Lutron HomeWorks QSX / RA3 are stored under `mock-server/lutron-certs/<host>.{key,cert,ca}`. They survive mock-server restarts but are git-ignored.

---

## License

Proprietary — © Wave-AVI Ltd. All rights reserved.
