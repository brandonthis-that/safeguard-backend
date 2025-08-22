const { postgresPool } = require('../config/database');
const bcrypt = require('bcryptjs');
const logger = require('../utils/logger');

class User {
  constructor() {
    this.tableName = 'users';
  }

  // Create user table if it doesn't exist
  async createTable() {
    try {
      const query = `
        CREATE TABLE IF NOT EXISTS ${this.tableName} (
          id SERIAL PRIMARY KEY,
          badge_number VARCHAR(20) UNIQUE NOT NULL,
          email VARCHAR(255) UNIQUE NOT NULL,
          password_hash VARCHAR(255) NOT NULL,
          first_name VARCHAR(100) NOT NULL,
          last_name VARCHAR(100) NOT NULL,
          phone_number VARCHAR(20),
          role VARCHAR(50) NOT NULL DEFAULT 'officer',
          rank VARCHAR(50),
          station_id INTEGER,
          department VARCHAR(100),
          is_active BOOLEAN DEFAULT true,
          last_login TIMESTAMP,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          created_by INTEGER REFERENCES users(id),
          updated_by INTEGER REFERENCES users(id)
        );
        
        CREATE INDEX IF NOT EXISTS idx_users_email ON ${this.tableName}(email);
        CREATE INDEX IF NOT EXISTS idx_users_badge_number ON ${this.tableName}(badge_number);
        CREATE INDEX IF NOT EXISTS idx_users_station_id ON ${this.tableName}(station_id);
        CREATE INDEX IF NOT EXISTS idx_users_role ON ${this.tableName}(role);
      `;
      
      await postgresPool.query(query);
      logger.database('Users table created/verified');
    } catch (error) {
      logger.error('Error creating users table:', error);
      throw error;
    }
  }

  // Create a new user
  async create(userData) {
    try {
      const {
        badgeNumber,
        email,
        password,
        firstName,
        lastName,
        phoneNumber,
        role,
        rank,
        stationId,
        department,
        createdBy
      } = userData;

      // Hash password
      const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
      const passwordHash = await bcrypt.hash(password, saltRounds);

      const query = `
        INSERT INTO ${this.tableName} (
          badge_number, email, password_hash, first_name, last_name,
          phone_number, role, rank, station_id, department, created_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING *
      `;

      const values = [
        badgeNumber, email, passwordHash, firstName, lastName,
        phoneNumber, role, rank, stationId, department, createdBy
      ];

      const result = await postgresPool.query(query, values);
      
      logger.audit('User created', {
        userId: result.rows[0].id,
        email,
        role,
        createdBy
      });

      return result.rows[0];
    } catch (error) {
      logger.error('Error creating user:', error);
      throw error;
    }
  }

  // Find user by ID
  async findById(id) {
    try {
      const query = `SELECT * FROM ${this.tableName} WHERE id = $1 AND is_active = true`;
      const result = await postgresPool.query(query, [id]);
      return result.rows[0] || null;
    } catch (error) {
      logger.error('Error finding user by ID:', error);
      throw error;
    }
  }

  // Find user by email
  async findByEmail(email) {
    try {
      const query = `SELECT * FROM ${this.tableName} WHERE email = $1 AND is_active = true`;
      const result = await postgresPool.query(query, [email]);
      return result.rows[0] || null;
    } catch (error) {
      logger.error('Error finding user by email:', error);
      throw error;
    }
  }

  // Find user by badge number
  async findByBadgeNumber(badgeNumber) {
    try {
      const query = `SELECT * FROM ${this.tableName} WHERE badge_number = $1 AND is_active = true`;
      const result = await postgresPool.query(query, [badgeNumber]);
      return result.rows[0] || null;
    } catch (error) {
      logger.error('Error finding user by badge number:', error);
      throw error;
    }
  }

  // Update user
  async update(id, updateData) {
    try {
      const {
        firstName,
        lastName,
        phoneNumber,
        role,
        rank,
        stationId,
        department,
        isActive,
        updatedBy
      } = updateData;

      const query = `
        UPDATE ${this.tableName} 
        SET first_name = COALESCE($1, first_name),
            last_name = COALESCE($2, last_name),
            phone_number = COALESCE($3, phone_number),
            role = COALESCE($4, role),
            rank = COALESCE($5, rank),
            station_id = COALESCE($6, station_id),
            department = COALESCE($7, department),
            is_active = COALESCE($8, is_active),
            updated_at = CURRENT_TIMESTAMP,
            updated_by = $9
        WHERE id = $10
        RETURNING *
      `;

      const values = [
        firstName, lastName, phoneNumber, role, rank,
        stationId, department, isActive, updatedBy, id
      ];

      const result = await postgresPool.query(query, values);
      
      if (result.rows[0]) {
        logger.audit('User updated', {
          userId: id,
          updatedBy,
          changes: updateData
        });
      }

      return result.rows[0] || null;
    } catch (error) {
      logger.error('Error updating user:', error);
      throw error;
    }
  }

  // Update password
  async updatePassword(id, newPassword, updatedBy) {
    try {
      const saltRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
      const passwordHash = await bcrypt.hash(newPassword, saltRounds);

      const query = `
        UPDATE ${this.tableName} 
        SET password_hash = $1, updated_at = CURRENT_TIMESTAMP, updated_by = $2
        WHERE id = $3
        RETURNING id
      `;

      const result = await postgresPool.query(query, [passwordHash, updatedBy, id]);
      
      if (result.rows[0]) {
        logger.audit('User password updated', {
          userId: id,
          updatedBy
        });
      }

      return result.rows[0] || null;
    } catch (error) {
      logger.error('Error updating user password:', error);
      throw error;
    }
  }

  // Update last login
  async updateLastLogin(id) {
    try {
      const query = `
        UPDATE ${this.tableName} 
        SET last_login = CURRENT_TIMESTAMP
        WHERE id = $1
      `;

      await postgresPool.query(query, [id]);
    } catch (error) {
      logger.error('Error updating last login:', error);
      throw error;
    }
  }

  // List users with pagination and filters
  async list(filters = {}, page = 1, limit = 20) {
    try {
      let whereClause = 'WHERE is_active = true';
      const values = [];
      let valueIndex = 1;

      // Add filters
      if (filters.role) {
        whereClause += ` AND role = $${valueIndex}`;
        values.push(filters.role);
        valueIndex++;
      }

      if (filters.stationId) {
        whereClause += ` AND station_id = $${valueIndex}`;
        values.push(filters.stationId);
        valueIndex++;
      }

      if (filters.department) {
        whereClause += ` AND department = $${valueIndex}`;
        values.push(filters.department);
        valueIndex++;
      }

      if (filters.search) {
        whereClause += ` AND (first_name ILIKE $${valueIndex} OR last_name ILIKE $${valueIndex} OR badge_number ILIKE $${valueIndex})`;
        values.push(`%${filters.search}%`);
        valueIndex++;
      }

      // Count total records
      const countQuery = `SELECT COUNT(*) FROM ${this.tableName} ${whereClause}`;
      const countResult = await postgresPool.query(countQuery, values);
      const total = parseInt(countResult.rows[0].count);

      // Get paginated results
      const offset = (page - 1) * limit;
      const query = `
        SELECT id, badge_number, email, first_name, last_name, phone_number,
               role, rank, station_id, department, is_active, last_login,
               created_at, updated_at
        FROM ${this.tableName} 
        ${whereClause}
        ORDER BY created_at DESC
        LIMIT $${valueIndex} OFFSET $${valueIndex + 1}
      `;

      values.push(limit, offset);
      const result = await postgresPool.query(query, values);

      return {
        users: result.rows,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit)
        }
      };
    } catch (error) {
      logger.error('Error listing users:', error);
      throw error;
    }
  }

  // Soft delete user
  async softDelete(id, deletedBy) {
    try {
      const query = `
        UPDATE ${this.tableName} 
        SET is_active = false, updated_at = CURRENT_TIMESTAMP, updated_by = $1
        WHERE id = $2
        RETURNING id
      `;

      const result = await postgresPool.query(query, [deletedBy, id]);
      
      if (result.rows[0]) {
        logger.audit('User soft deleted', {
          userId: id,
          deletedBy
        });
      }

      return result.rows[0] || null;
    } catch (error) {
      logger.error('Error soft deleting user:', error);
      throw error;
    }
  }

  // Verify password
  async verifyPassword(userId, password) {
    try {
      const user = await this.findById(userId);
      if (!user) return false;

      return await bcrypt.compare(password, user.password_hash);
    } catch (error) {
      logger.error('Error verifying password:', error);
      throw error;
    }
  }

  // Get user statistics
  async getStats() {
    try {
      const query = `
        SELECT 
          COUNT(*) as total_users,
          COUNT(CASE WHEN is_active = true THEN 1 END) as active_users,
          COUNT(CASE WHEN role = 'officer' THEN 1 END) as officers,
          COUNT(CASE WHEN role = 'supervisor' THEN 1 END) as supervisors,
          COUNT(CASE WHEN role = 'admin' THEN 1 END) as admins,
          COUNT(CASE WHEN role = 'super_admin' THEN 1 END) as super_admins
        FROM ${this.tableName}
      `;

      const result = await postgresPool.query(query);
      return result.rows[0];
    } catch (error) {
      logger.error('Error getting user stats:', error);
      throw error;
    }
  }
}

module.exports = new User();
