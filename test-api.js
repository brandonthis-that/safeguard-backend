const axios = require('axios');

const BASE_URL = 'http://localhost:3000/api/v1';

// Test configuration
const testConfig = {
  timeout: 5000,
  headers: {
    'Content-Type': 'application/json'
  }
};

// Test functions
async function testHealthCheck() {
  try {
    console.log('🏥 Testing health check...');
    const response = await axios.get('http://localhost:3000/health', testConfig);
    console.log('✅ Health check passed:', response.data);
    return true;
  } catch (error) {
    console.log('❌ Health check failed:', error.message);
    return false;
  }
}

async function testAuthEndpoints() {
  try {
    console.log('\n🔐 Testing authentication endpoints...');
    
    // Test login with default admin
    const loginData = {
      email: 'admin@safeguard.local',
      password: 'admin123'
    };
    
    const loginResponse = await axios.post(`${BASE_URL}/auth/login`, loginData, testConfig);
    console.log('✅ Login successful:', loginResponse.data.message);
    
    const token = loginResponse.data.data.token;
    
    // Test protected endpoint
    const profileResponse = await axios.get(`${BASE_URL}/auth/me`, {
      ...testConfig,
      headers: {
        ...testConfig.headers,
        'Authorization': `Bearer ${token}`
      }
    });
    console.log('✅ Profile access successful:', profileResponse.data.data.email);
    
    return true;
  } catch (error) {
    console.log('❌ Authentication test failed:', error.response?.data?.error?.message || error.message);
    return false;
  }
}

async function testPublicEndpoints() {
  try {
    console.log('\n🌐 Testing public endpoints...');
    
    // Test incident report creation
    const reportData = {
      incidentType: 'theft',
      description: 'Test incident report for API testing',
      location: 'Test Location, Nairobi',
      incidentDate: new Date().toISOString(),
      reporterName: 'Test Reporter',
      reporterPhone: '+254700000001',
      urgency: 'medium'
    };
    
    const reportResponse = await axios.post(`${BASE_URL}/reports/create`, reportData, testConfig);
    console.log('✅ Report creation successful:', reportResponse.data.message);
    
    // Test police hire application
    const hireData = {
      applicantName: 'Test Applicant',
      applicantPhone: '+254700000002',
      applicantEmail: 'test@example.com',
      serviceType: 'event_security',
      eventDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      eventLocation: 'Test Event Location',
      duration: 8,
      officersRequired: 2,
      description: 'Test event security request'
    };
    
    const hireResponse = await axios.post(`${BASE_URL}/police-hire/apply`, hireData, testConfig);
    console.log('✅ Police hire application successful:', hireResponse.data.message);
    
    return true;
  } catch (error) {
    console.log('❌ Public endpoints test failed:', error.response?.data?.error?.message || error.message);
    return false;
  }
}

async function runTests() {
  console.log('🧪 Starting Safeguard Backend API Tests...\n');
  
  const healthCheck = await testHealthCheck();
  if (!healthCheck) {
    console.log('\n❌ Health check failed. Make sure the server is running.');
    return;
  }
  
  const authTest = await testAuthEndpoints();
  const publicTest = await testPublicEndpoints();
  
  console.log('\n📊 Test Results:');
  console.log(`   Health Check: ${healthCheck ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`   Authentication: ${authTest ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`   Public Endpoints: ${publicTest ? '✅ PASS' : '❌ FAIL'}`);
  
  if (healthCheck && authTest && publicTest) {
    console.log('\n🎉 All tests passed! The API is working correctly.');
  } else {
    console.log('\n⚠️  Some tests failed. Check the error messages above.');
  }
}

// Run tests if this file is executed directly
if (require.main === module) {
  runTests().catch(console.error);
}

module.exports = { runTests };
