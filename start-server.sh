#!/bin/bash

# SuperSplax Mail Server Startup Script
echo "🚀 Starting SuperSplax Mail Server..."

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Check if Docker is running
if ! docker info >/dev/null 2>&1; then
    echo -e "${RED}❌ Docker is not running. Please start Docker first.${NC}"
    exit 1
fi

echo -e "${BLUE}📦 Starting Docker services...${NC}"
docker-compose up -d

echo -e "${YELLOW}⏳ Waiting for services to start...${NC}"
sleep 30

echo -e "${BLUE}🔍 Checking service health...${NC}"

# Check PostgreSQL
if docker exec supersplax-postgres pg_isready -U supersplax -d supersplax_mail >/dev/null 2>&1; then
    echo -e "${GREEN}✅ PostgreSQL: Healthy${NC}"
else
    echo -e "${RED}❌ PostgreSQL: Not ready${NC}"
fi

# Check Redis
if docker exec supersplax-redis redis-cli ping >/dev/null 2>&1; then
    echo -e "${GREEN}✅ Redis: Healthy${NC}"
else
    echo -e "${RED}❌ Redis: Not ready${NC}"
fi

# Check Elasticsearch
if curl -s http://localhost:9200/_cluster/health >/dev/null 2>&1; then
    echo -e "${GREEN}✅ Elasticsearch: Healthy${NC}"
else
    echo -e "${RED}❌ Elasticsearch: Not ready${NC}"
fi

# Check Kafka
if docker exec supersplax-kafka-cluster kafka-topics --bootstrap-server localhost:9092 --list >/dev/null 2>&1; then
    echo -e "${GREEN}✅ Kafka: Healthy${NC}"
else
    echo -e "${RED}❌ Kafka: Not ready${NC}"
fi

echo -e "${BLUE}📚 Installing Node.js dependencies...${NC}"
npm install

echo -e "${BLUE}🗄️ Running database migrations...${NC}"
npx prisma migrate deploy

echo -e "${BLUE}🌱 Seeding database...${NC}"
npx prisma db seed

echo -e "${GREEN}🎉 SuperSplax Mail Server is ready!${NC}"
echo ""
echo -e "${BLUE}📊 Available Services:${NC}"
echo -e "  🌐 Main Application:     ${GREEN}http://localhost:3000${NC}"
echo -e "  🔧 Admin Dashboard:      ${GREEN}http://localhost:3000/admin${NC}"
echo -e "  📈 System Dashboard:     ${GREEN}http://localhost:3000/system${NC}"
echo -e "  🔍 Kibana:              ${GREEN}http://localhost:5601${NC}"
echo -e "  📊 Kafka UI:             ${GREEN}http://localhost:8090${NC}"
echo -e "  🗃️  pgAdmin:             ${GREEN}http://localhost:8083${NC}"
echo -e "  📋 Schema Registry:      ${GREEN}http://localhost:3030${NC}"
echo ""
echo -e "${YELLOW}🚀 Starting development server...${NC}"
npm run dev
