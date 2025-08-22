#!/bin/bash

echo "🚀 Starting Safeguard Backend Development Environment..."

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker is not running. Please start Docker first."
    exit 1
fi

# Check if Docker Compose is available
if ! command -v docker-compose > /dev/null 2>&1 && ! docker compose version > /dev/null 2>&1; then
    echo "❌ Docker Compose is not installed."
    echo "Please install Docker Compose:"
    echo "  Ubuntu/Debian: sudo apt-get install docker-compose"
    echo "  macOS: brew install docker-compose"
    echo "  Or download from: https://docs.docker.com/compose/install/"
    exit 1
fi

# Set docker compose command
if command -v docker-compose > /dev/null 2>&1; then
    DOCKER_COMPOSE="docker-compose"
else
    DOCKER_COMPOSE="docker compose"
fi

# Check if .env file exists
if [ ! -f .env ]; then
    echo "📝 Creating .env file from template..."
    cp env.example .env
    echo "✅ .env file created. Please review and update the configuration."
fi

# Create necessary directories
echo "📁 Creating necessary directories..."
mkdir -p uploads/reports logs

# Install dependencies
echo "📦 Installing Node.js dependencies..."
npm install

# Start services with Docker Compose
echo "🐳 Starting services with Docker Compose..."
$DOCKER_COMPOSE up -d

# Wait for services to be ready
echo "⏳ Waiting for services to be ready..."
sleep 10

# Check service health
echo "🏥 Checking service health..."
if curl -f http://localhost:3000/health > /dev/null 2>&1; then
    echo "✅ Safeguard Backend is running at http://localhost:3000"
    echo "✅ Health check: http://localhost:3000/health"
    echo "✅ API Base: http://localhost:3000/api/v1"
    echo ""
    echo "🔧 Management Interfaces:"
    echo "   - pgAdmin (PostgreSQL): http://localhost:5050"
    echo "     Email: admin@safeguard.local, Password: admin123"
    echo "   - MongoDB Express: http://localhost:8081"
    echo "     Username: admin, Password: admin123"
    echo ""
    echo "🔑 Default Super Admin:"
    echo "   - Email: admin@safeguard.local"
    echo "   - Password: admin123"
    echo ""
    echo "📚 API Documentation: Check the README.md file"
    echo ""
    echo "🛑 To stop services: docker-compose down"
    echo "🔄 To restart: docker-compose restart"
else
    echo "❌ Service health check failed. Check logs with: docker-compose logs safeguard-backend"
    exit 1
fi
