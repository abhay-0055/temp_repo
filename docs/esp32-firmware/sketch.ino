#include <WiFi.h>
#include <WebServer.h>

const char* SSID     = "YOUR_WIFI_SSID";
const char* PASSWORD = "YOUR_WIFI_PASSWORD";

const int LED_PIN = 2;  // onboard LED on most ESP32 dev boards

WebServer server(80);

void handlePing() {
  server.send(200, "text/plain", "OK");
}

void handleTrigger() {
  String cmd = server.arg("cmd");
  Serial.println("Trigger received: " + cmd);

  // Blink onboard LED 3× as stand-in for relay pulse.
  // Replace this block with your relay GPIO logic when wiring to the robot arm.
  for (int i = 0; i < 3; i++) {
    digitalWrite(LED_PIN, HIGH); delay(200);
    digitalWrite(LED_PIN, LOW);  delay(200);
  }

  server.send(200, "text/plain", "OK");
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);

  WiFi.begin(SSID, PASSWORD);
  Serial.print("Connecting to WiFi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();
  Serial.print("IP address: ");
  Serial.println(WiFi.localIP());

  server.on("/ping",    HTTP_GET, handlePing);
  server.on("/trigger", HTTP_GET, handleTrigger);
  server.begin();
  Serial.println("HTTP server started");
}

void loop() {
  server.handleClient();
}
