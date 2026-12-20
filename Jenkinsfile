pipeline {
    agent any
    stages {
        stage('Checkout SCM') {
            steps { checkout scm }
        }
        stage('Syntax & Integrity Test') {
            steps {
                sh 'python3 -m py_compile backend/app.py'
                sh 'docker compose config -q'
            }
        }
        stage('Build & Scale Deploy') {
            steps {
                sh 'docker compose up -d --build --scale backend=2'
                sh 'docker compose restart nginx'
            }
        }
        stage('Health Check Verification') {
            steps {
                sh '''
                for i in $(seq 1 15); do
                  curl -fs http://localhost:8081/health && exit 0
                  sleep 3
                done
                exit 1
                '''
            }
        }
    }
}