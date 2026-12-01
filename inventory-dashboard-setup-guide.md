# Inventory Dashboard -- Setup & Run Guide

આ guide માં React + Node.js + Supabase આધારિત Inventory Dashboard starter
ને તમારા computer પર ચલાવવાની અને પછી hosting પર deploy કરવાની શરૂઆતની
steps છે.

## 1. જરૂરી વસ્તુઓ

તમારા computer માં આ install હોવું જોઈએ:

-   **Node.js LTS** -- https://nodejs.org/
-   **Git** -- https://git-scm.com/
-   **Code editor** -- Visual Studio Code:
    https://code.visualstudio.com/
-   **Supabase account** -- https://supabase.com/
-   **GitHub account** -- https://github.com/

Node.js અને npm install થયા છે કે નહીં તે ચકાસવા Terminal / Command Prompt માં
ચલાવો:

``` bash
node -v
npm -v
git --version
```

## 2. Project extract કરો

1.  `inventory-dashboard-starter.zip` download કરો.
2.  ZIP file ને Extract કરો.
3.  Extract થયેલા `inventory-dashboard` folder ને VS Code માં open કરો.

Project structure:

``` text
inventory-dashboard/
├── client/       # React frontend
├── server/       # Node.js + Express backend
├── supabase/
│   └── schema.sql
└── README.md
```

## 3. Supabase database બનાવો

1.  https://supabase.com/dashboard ખોલો.
2.  **New project** પસંદ કરો.
3.  Project name `inventory-dashboard` રાખો.
4.  Database માટે મજબૂત password બનાવો અને સુરક્ષિત જગ્યાએ સાચવો.
5.  Region માં ઉપલબ્ધ નજીકનો region પસંદ કરો.
6.  Project તૈયાર થયા પછી ડાબી બાજુ **SQL Editor** ખોલો.
7.  Project ના `supabase/schema.sql` file નો સંપૂર્ણ SQL copy કરીને SQL
    Editor માં paste કરો.
8.  **Run** દબાવો.

આથી `products` અને `stock_movements` tables બનશે.

### Supabase keys મેળવો

Supabase project માં Project Settings → API (અથવા API Keys) માંથી આ values
મેળવો:

-   Project URL
-   anon / publishable key
-   service_role / secret key

**ખાસ સુરક્ષા:** `service_role` key ને frontend, GitHub, screenshot કે
public chat માં ક્યારેય ન મૂકશો. આ key ફક્ત backend ની `.env` file માં જ
રાખવાની છે.

## 4. Frontend environment file બનાવો

`client` folder માં `.env.example` ની copy બનાવી તેનું નામ `.env` રાખો.

`client/.env` માં તમારી values भरो:

``` env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
VITE_API_URL=http://localhost:5000
```

`YOUR_PROJECT` અને key ને તમારા Supabase project ની સાચી values થી બદલો.

## 5. Backend environment file બનાવો

`server` folder માં `.env.example` ની copy બનાવી તેનું નામ `.env` રાખો.

`server/.env` માં તમારી values भरो:

``` env
PORT=5000
CLIENT_ORIGIN=http://localhost:5173
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
```

અહીં `SUPABASE_SERVICE_ROLE_KEY` માં Supabase ની secret/service-role key
નાખો. આ file private રાખો.

## 6. Backend ચલાવો

VS Code માં Terminal ખોલો અને આ commands ચલાવો:

``` bash
cd server
npm install
npm run dev
```

Backend સામાન્ય રીતે `http://localhost:5000` પર શરૂ થશે.

Health check માટે browser માં આ URL ખોલો:

http://localhost:5000/api/health

આવો response આવવો જોઈએ:

``` json
{"status":"ok"}
```

## 7. Frontend ચલાવો

બીજું Terminal ખોલો. Project ના root folder માંથી ચલાવો:

``` bash
cd client
npm install
npm run dev
```

Vite જે local URL બતાવે તે ખોલો. સામાન્ય રીતે:

http://localhost:5173

## 8. Account બનાવો અને login કરો

1.  Browser માં `http://localhost:5173` ખોલો.
2.  **Create an account** પસંદ કરો.
3.  Email અને ઓછામાં ઓછા 6 અક્ષરનો password નાખો.
4.  Supabase માં email confirmation ચાલુ હોય તો inbox માંથી email confirm
    કરો.
5.  પછી Login કરો.
6.  Login થયા પછી Inventory Dashboard ખુલશે.

આ dashboard માં હાલ products count, stock quantity, low-stock count અને
recent stock movements ના summary cards છે.

## 9. Sample products ઉમેરો

હાલના starter માં product management form નથી. Dashboard માં sample data
જોવા માટે Supabase → SQL Editor માં આ SQL ચલાવો:

``` sql
insert into public.products (sku, name, category, quantity, reorder_level)
values
  ('SKU-001', 'Sample Product A', 'General', 25, 5),
  ('SKU-002', 'Sample Product B', 'General', 8, 10);
```

પછી Dashboard પર **Refresh** દબાવો.

## 10. GitHub પર code push કરો

Project ના root folder માં Terminal ખોલો:

``` bash
git init
git add .
git commit -m "Initial inventory dashboard"
git branch -M main
git remote add origin "https://github.com/dhrumilM1999/inventory"
git push -u origin main
```

`YOUR_GITHUB_REPOSITORY_URL` ને તમારી GitHub repository ના URL થી બદલો.

`.env` files ને GitHub પર push ન કરો. Project માં `.gitignore` files છે,
છતાં push કરતા પહેલાં ખાતરી કરો કે કોઈ secret commit થયું નથી.

## 11. Free hosting પર deploy કરવાની રૂપરેખા

### Backend -- Render

1.  https://render.com/ પર account બનાવો.
2.  GitHub repository connect કરો.
3.  New → Web Service પસંદ કરો.
4.  Root Directory: `server`
5.  Build Command: `npm install`
6.  Start Command: `npm start`
7.  Free instance પસંદ કરો.
8.  Render માં backend environment variables ઉમેરો:
    -   `PORT` (Render આપતું port વાપરવા માટે app પહેલેથી configured છે; આ
        variable optional છે)
    -   `CLIENT_ORIGIN` -- deploy થયેલા frontend નું exact URL
    -   `SUPABASE_URL`
    -   `SUPABASE_ANON_KEY`
    -   `SUPABASE_SERVICE_ROLE_KEY`
9.  Deploy કરો અને backend URL નોંધો.

### Frontend -- Cloudflare Pages

1.  https://dash.cloudflare.com/ ખોલો.
2.  Workers & Pages → Create → Pages → Connect to Git પસંદ કરો.
3.  GitHub repository પસંદ કરો.
4.  Root Directory: `client`
5.  Build Command: `npm run build`
6.  Build Output Directory: `dist`
7.  Frontend environment variables ઉમેરો:
    -   `VITE_SUPABASE_URL`
    -   `VITE_SUPABASE_ANON_KEY`
    -   `VITE_API_URL` -- Render backend URL
8.  Deploy કરો.

Deploy પછી Render માં `CLIENT_ORIGIN` ને Cloudflare Pages ના exact
frontend URL સાથે update કરો. Frontend environment variable બદલાય તો નવી
deployment કરો.

## 12. Deployment પછી ચકાસણી

-   Frontend URL HTTPS સાથે ખુલે છે.
-   Signup અને Login થાય છે.
-   Login વગર dashboard access થતો નથી.
-   Dashboard API response આપે છે.
-   Products table માં sample data ઉમેર્યા પછી summary દેખાય છે.
-   Browser console માં CORS અથવા API errors નથી.
-   `.env` અને service-role key જાહેર થયાં નથી.

## 13. Production પહેલાં જરૂરી કામ

આ starter શરૂઆત માટે છે; સંપૂર્ણ inventory system હજી નથી. Real stock
transactions માટે ઉપયોગ કરતાં પહેલાં:

-   Stock IN / OUT APIs બનાવો.
-   Stock balance update અને movement insert ને એક જ PostgreSQL
    transaction અથવા database function માં કરો.
-   Concurrent stock OUT વખતે negative stock થતું અટકાવો.
-   Admin / Staff roles અને permissions અમલમાં મૂકો.
-   Input validation, rate limiting અને audit logging ઉમેરો.
-   નિયમિત database export/backup અને restore test રાખો.
-   Delete કરતાં પહેલાં stock history અને audit requirements તપાસો.

## Free plan ની મર્યાદાઓ

Free hosting માં uptime ની ખાતરી નથી. Render free web service inactivity
પછી sleep થઈ શકે છે અને request આવે ત્યારે ફરી start થવામાં સમય લાગી શકે છે.
Supabase Free project inactivity પછી pause થઈ શકે છે અને paid plan જેવી
automatic backup guarantees નથી. આથી મહત્વપૂર્ણ business stock records માટે
અલગ backup રાખો અને zero-cost setup ને guaranteed production reliability ન
માનો.

------------------------------------------------------------------------

**Help:** કોઈ step પર error આવે તો error message અને કયા step પર આવ્યો તે
share કરો. `.env` ની values, passwords, API keys અથવા service-role key
ક્યારેય share ન કરશો.
