# 🚀 Safeguard Backend - Quick Start Guide

## Prerequisites

- **Node.js 18+** - [Download here](https://nodejs.org/)
- **Docker & Docker Compose** - [Download here](https://docs.docker.com/get-docker/)
- **Git** - [Download here](https://git-scm.com/)

## 🏃‍♂️ Quick Start (Recommended)

### Option 1: Automated Setup (Easiest)
```bash
# Clone the repository
git clone <your-repo-url>
cd safeguard-backend

# Run the automated setup script
./start.sh
```

### Option 2: Manual Setup
```bash
# Clone the repository
git clone <your-repo-url>
cd safeguard-backend

# Install dependencies
npm install

# Copy environment file
cp env.example .env

# Start services with Docker
docker-compose up -d

# Start the application
npm run dev
```

## 🔧 What Gets Set Up

The setup script automatically:
- ✅ Creates necessary directories (`uploads/`, `logs/`)
- ✅ Installs Node.js dependencies
- ✅ Starts all required services (PostgreSQL, MongoDB, Redis)
- ✅ Initializes the database with default data
- ✅ Starts the Safeguard Backend server
- ✅ Provides management interfaces

## 🌐 Access Points

| Service | URL | Credentials |
|---------|-----|-------------|
| **Safeguard Backend** | http://localhost:3000 | - |
| **Health Check** | http://localhost:3000/health | - |
| **API Base** | http://localhost:3000/api/v1 | - |
| **pgAdmin** | http://localhost:5050 | admin@safeguard.local / admin123 |
| **MongoDB Express** | http://localhost:8081 | admin / admin123 |

## 🔑 Default Admin Account

- **Email**: admin@safeguard.local
- **Password**: admin123
- **Role**: super_admin

## 📱 Test the API

```bash
# Test the API endpoints
npm run test:api

# Or test individual endpoints
curl http://localhost:3000/health
curl http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@safeguard.local","password":"admin123"}'
```

## 🛠️ Development Commands

```bash
# Start development server
npm run dev

# Run tests
npm test

# Lint code
npm run lint

# Docker commands
npm run docker:up      # Start services
npm run docker:down    # Stop services
npm run docker:logs    # View logs
```

## 📁 Project Structure

```
safeguard-backend/
├── src/
│   ├── config/          # Database & Redis configuration
│   ├── middleware/      # Authentication & error handling
│   ├── models/          # Database models
│   ├── routes/          # API routes
│   ├── utils/           # Utilities & logging
│   └── server.js        # Main server file
├── uploads/             # File uploads
├── logs/                # Application logs
├── docker-compose.yml   # Docker services
├── Dockerfile           # Application container
├── init-db.sql          # Database initialization
└── start.sh             # Setup script
```

## 🔍 Key Features Implemented

### ✅ Public Services
- **Incident Reporting** - `/api/v1/reports/create`
- **Police Hire** - `/api/v1/police-hire/apply`
- **Bail Payments** - `/api/v1/bail/pay`
- **Medical Reports (P3)** - `/api/v1/p3/request`

### ✅ Police Services
- **Digital OB** - `/api/v1/ob/entry`
- **Case Management** - `/api/v1/cases/*`
- **Authentication** - `/api/v1/auth/*`

### ✅ Security Features
- JWT Authentication
- Role-based Access Control
- Rate Limiting
- Input Validation
- Audit Logging

## 🚨 Troubleshooting

### Service Won't Start
```bash
# Check Docker status
docker ps

# View service logs
docker-compose logs safeguard-backend

# Restart services
docker-compose restart
```

### Database Connection Issues
```bash
# Check database status
docker-compose ps postgres mongodb redis

# Reset databases
docker-compose down -v
docker-compose up -d
```

### Port Already in Use
```bash
# Check what's using the port
lsof -i :3000

# Kill the process or change port in .env
```

## 📚 Next Steps

1. **Review the API endpoints** in the route files
2. **Customize the configuration** in `.env`
3. **Add your business logic** to the route handlers
4. **Implement database models** for production use
5. **Add comprehensive testing** with Jest
6. **Set up CI/CD pipeline** for deployment

## 🆘 Need Help?

- Check the logs: `npm run docker:logs`
- Review the README.md for detailed documentation
- Check the API endpoints in the route files
- Verify Docker services are running: `docker-compose ps`

## 🎯 Development Tips

- Use `npm run dev` for development with auto-reload
- Check the health endpoint to verify service status
- Use the management interfaces (pgAdmin, MongoDB Express) for database inspection
- Monitor logs for debugging: `tail -f logs/combined.log`
- Test API endpoints with the included test script: `npm run test:api`

---

**Happy Coding! 🚀**
