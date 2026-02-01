# TransferTool

A college credit transfer lookup tool that helps students explore course equivalencies and plan their transfer credits between institutions.

## Tech Stack

- **Framework**: Next.js 16 (App Router)
- **Database**: PostgreSQL with Prisma ORM
- **Styling**: Tailwind CSS v4
- **Language**: TypeScript
- **Forms**: React Hook Form + Zod validation

## Data Sources

TransferTool aggregates transfer articulation data from multiple state systems:

| Region | Source | Data |
|--------|--------|------|
| California | [ASSIST.org](https://assist.org) | UC/CSU/CCC articulation agreements |
| Texas | UT Austin ATE | Texas public university transfers |
| Wisconsin | WTCS/UW TED | Wisconsin Technical College System |
| Illinois | iTransfer/IAI | Illinois Articulation Initiative |
| Pennsylvania | PA College Transfer | PASSHE & community colleges |
| New York | SUNY/CUNY | State university equivalencies |
| Ohio | Ohio TES | Transfer Evaluation System |
| Ivy League | AP/IB Policies | Advanced Placement & IB credit policies |

## Getting Started

### Prerequisites

- Node.js 20+
- PostgreSQL database (local, Docker, Supabase, Neon, etc.)

### Installation

1. **Clone and install dependencies**
   ```bash
   git clone <repo-url>
   cd app
   npm install
   ```

2. **Configure environment**
   ```bash
   cp .env.example .env
   # Edit .env with your database connection string
   ```

3. **Set up database**
   ```bash
   # Generate Prisma client
   npx prisma generate

   # Push schema to database
   npx prisma db push
   ```

4. **Seed data** (optional - populates sample transfer data)
   ```bash
   npm run db:seed
   ```

5. **Start development server**
   ```bash
   npm run dev
   ```

6. Open [http://localhost:3000](http://localhost:3000)

## Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server |
| `npm run build` | Build for production |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint |
| `npm run db:push` | Push Prisma schema to database |
| `npm run db:seed` | Seed database with sample data |
| `npx prisma studio` | Open Prisma database browser |
| `npx prisma migrate reset` | Reset DB and re-seed (destructive) |

## Project Structure

```
app/
├── data/              # Scraped transfer data by region
├── prisma/
│   ├── schema.prisma  # Database schema
│   ├── seed.ts        # Main seeder
│   └── seed-*.ts      # Region-specific seeders
├── scripts/           # Data scraping scripts
├── src/
│   ├── app/           # Next.js App Router pages & API
│   ├── components/    # React components
│   ├── lib/           # Utilities (db client, helpers)
│   └── generated/     # Prisma generated client
└── public/            # Static assets
```

## API Endpoints

- `GET /api/institutions` - List all institutions
- `GET /api/courses` - Search courses
- `GET /api/equivalencies` - List equivalencies
- `GET /api/equivalencies/search` - Search transfer equivalencies
- `GET/POST /api/plans` - Transfer plan management

## License

MIT - see [LICENSE](LICENSE)
