# Desktop Content Explorer

## Overview

The Desktop Content Explorer is a JavaFX-based desktop application for managing and exploring content in the Percussion CMS system.

> **8.2 scope note (epic #7663):** DCE is **legacy maintenance only** and is **not** an 8.2 client — 8.2 users use the web Content Explorer (`specs/992-react-content-explorer`, `WebUI/README.md`). This module stays build-compatible on the Java 25 / JavaFX 25 floor; launch/smoke is out of 8.2 scope.

## Requirements

- **Java 25** or higher (8.2 baseline, epic #7663)
- **JavaFX 25** (automatically included as Maven dependency via parent `javafx.version`)
- **Maven 3.6+** for building

## Setup Instructions

### Java 25 Setup

Ensure you have Java 25 or higher installed:

```bash
java -version
```

The output should show version 25 or higher.

### Building the Module

The module uses Maven for dependency management and includes JavaFX 25 dependencies:

```bash
cd modules/DesktopContentExplorer
mvn clean compile
```

### JavaFX Dependencies

The module automatically includes the following JavaFX 25 dependencies:
- `javafx-controls` - Core JavaFX controls
- `javafx-fxml` - FXML support for declarative UI
- `javafx-web` - WebView component

### Running the Application

To run the Desktop Content Explorer using the JavaFX Maven plugin:

```bash
mvn javafx:run
```

Or using the traditional exec plugin:

```bash
mvn exec:java -Dexec.mainClass="com.percussion.cx.PSContentExplorerApplication"
```

Or build the shaded JAR and run:

```bash
mvn package
java -jar target/perc-content-explorer-8.2.0-SNAPSHOT.jar
```

> Legacy only: running the desktop app is maintenance verification, not an 8.2 gate.

## Testing

The module uses JUnit 5 for testing. Run tests with:

```bash
mvn test
```

## Modular Architecture

The module is designed to work with the Java module system. The module descriptor (`module-info.java`) defines the required dependencies and exported packages.

> 8.2 baseline is Java 25 (epic #7663); the Java 17 / JavaFX 21 notes below are historical.

## Migration Notes

This module has been upgraded from Java 8/JavaFX 11 to Java 17/JavaFX 21:
- Updated compiler source and target to Java 17
- Upgraded JavaFX dependencies to version 21
- Added JavaFX FXML support
- Updated tests to use JUnit 5
- Prepared for Java module system integration
