# Safeguard Backend - Police Management System

A modern, microservices-based backend system for comprehensive police management and citizen services.

## 🚀 Features

### Public Engagement Services
- **Incident/Crime Reporting**: Digital crime reporting with multimedia support
- **Police Services Hire**: Private security application management
- **Cash Bail Payments**: Digital payment processing
- **Medical Reports (P3)**: Digital medical report system

### Core Police Services
- **Digital OB (Occurrence Book)**: Digital occurrence book management
- **Case Management**: Comprehensive case file management
- **Human Capital Management**: Personnel and recruitment management
- **Asset & Fleet Management**: Equipment and vehicle tracking
- **Surveillance Management**: CCTV and ANPR data integration
- **Complaint Management**: Internal and external complaint handling

### Advanced Features
- **Real-time Communication**: WebSocket-based notifications
- **Analytics & Reporting**: Data-driven insights and dashboards
- **Multi-factor Authentication**: Enhanced security measures
- **Audit Trails**: Comprehensive activity logging
- **Role-based Access Control**: Secure permission management

## 🏗️ Architecture

- **Microservices Architecture**: Modular, scalable design
- **API Gateway**: Centralized request routing and management
- **Multi-Database**: PostgreSQL for structured data, MongoDB for unstructured
- **Real-time Communication**: Socket.io for instant updates
- **Containerized Deployment**: Docker and Kubernetes ready

## 🛠️ Technology Stack

- **Framework**: Express.js
- **Databases**: PostgreSQL, MongoDB, Redis
- **Authentication**: JWT with MFA
- **Real-time**: Socket.io
- **File Upload**: Multer
- **Validation**: Joi, Express-validator
- **Testing**: Jest, Supertest
- **Logging**: Winston
- **Security**: Helmet, Rate limiting, CORS

## 📋 Prerequisites

- Node.js 18+ 
- PostgreSQL 12+
- MongoDB 5+
- Redis 6+
- Docker (optional)

## 🚀 Quick Start

### 1. Clone and Install
```bash
git clone <repository-url>
cd safeguard-backend
npm install
```

### 2. Environment Setup
```bash
cp env.example .env
# Edit .env with your configuration
```

### 3. Database Setup
```bash
# PostgreSQL
createdb safeguard_db
# MongoDB will be created automatically on first connection
```

### 4. Run Migrations
```bash
npm run migrate
npm run seed
```

### 5. Start Development Server
```bash
npm run dev
```

The API will be available at `http://localhost:3000`

## 📚 API Documentation

### Base URL
```
http://localhost:3000/api/v1
```

### Authentication
All protected endpoints require a valid JWT token in the Authorization header:
```
Authorization: Bearer <your-jwt-token>
```

### Key Endpoints

#### Public Services
- `POST /reports/create` - Create crime report
- `GET /reports/:id` - Get report status
- `POST /police-hire/apply` - Apply for police services
- `POST /bail/pay` - Process bail payment
- `POST /p3/request` - Request medical report

#### Police Services
- `POST /ob/entry` - Create OB entry
- `GET /ob/entries` - Search OB entries
- `POST /cases/create` - Create case file
- `PUT /cases/:id/update` - Update case
- `GET /cases/:id` - Get case details

#### Management
- `GET /analytics/dashboard` - Analytics dashboard
- `GET /personnel` - Personnel management
- `GET /assets` - Asset tracking

## 🔒 Security Features

- **JWT Authentication**: Secure token-based authentication
- **Role-based Access Control**: Granular permission management
- **Rate Limiting**: API abuse prevention
- **Input Validation**: Comprehensive request validation
- **Audit Logging**: Complete activity tracking
- **Data Encryption**: AES-256 encryption at rest
- **TLS/SSL**: Secure data transmission

## 🧪 Testing

```bash
# Run all tests
npm test

# Run tests in watch mode
npm run test:watch

# Run specific test file
npm test -- --testPathPattern=reports
```

## 📊 Monitoring

The system includes comprehensive monitoring:
- **Health Checks**: `/health` endpoint
- **Metrics**: Prometheus-compatible metrics
- **Logging**: Structured logging with Winston
- **Performance**: Response time monitoring

## 🚀 Deployment

### Docker
```bash
docker build -t safeguard-backend .
docker run -p 3000:3000 safeguard-backend
```

### Production
```bash
NODE_ENV=production npm start
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

## 📄 License

MIT License - see LICENSE file for details

## 🆘 Support

For support and questions:
- Create an issue in the repository
- Contact the development team
- Check the API documentation

## 🔄 Updates

Stay updated with the latest features and security patches by regularly pulling from the main branch.
