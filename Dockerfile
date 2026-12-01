# --- Builder Stage ---
FROM node:20-alpine AS builder
WORKDIR /app

# Install openssl for Prisma
RUN apk add --no-cache openssl

COPY package*.json ./
COPY prisma ./prisma/

# Install all dependencies (including devDependencies for building)
RUN npm ci

COPY tsconfig.json ./
COPY src ./src/

# Generate Prisma Client and build the TypeScript code
RUN npx prisma generate && npm run build


# --- Runner Stage ---
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production

# Install openssl for Prisma runtime
RUN apk add --no-cache openssl

COPY package*.json ./
COPY prisma ./prisma/

# Install only production dependencies
RUN npm ci --omit=dev && npx prisma generate

# Copy the built files from the builder stage
COPY --from=builder /app/dist ./dist

# Create directories for uploads and logs
RUN mkdir -p uploads logs

# Set proper permissions (assuming node user)
RUN chown -R node:node /app
USER node

EXPOSE 5000

# Start command
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]