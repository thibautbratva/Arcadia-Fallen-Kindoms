// Projet Gradle des plugins Arcadia FK. Compiler avec : .\build.ps1
plugins {
    java
}

allprojects {
    group = "shop.arcadialife.fk"
    version = "0.1.0"
    repositories {
        mavenCentral()
        maven("https://repo.papermc.io/repository/maven-public/")
        maven("https://repo.hpfxd.com/releases/")
    }
}

subprojects {
    apply(plugin = "java")
    tasks.withType<JavaCompile>().configureEach {
        options.encoding = "UTF-8"
        options.compilerArgs.addAll(listOf("-Xlint:deprecation", "-Xlint:-options"))
    }
    tasks.withType<Test>().configureEach { useJUnitPlatform() }
    dependencies {
        "testImplementation"(platform("org.junit:junit-bom:5.13.4"))
        "testImplementation"("org.junit.jupiter:junit-jupiter")
        "testRuntimeOnly"("org.junit.platform:junit-platform-launcher")
    }
}

// Versions des API (vérifiées le 16/12/2026)
extra["paperApi"] = "io.papermc.paper:paper-api:26.3.build.277-stable"
extra["pandaApi"] = "com.hpfxd.pandaspigot:pandaspigot-api:1.8.8-R0.1-SNAPSHOT"
extra["velocityApi"] = "com.velocitypowered:velocity-api:4.4.1"
